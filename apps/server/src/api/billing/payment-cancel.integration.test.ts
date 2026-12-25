// Test TÍCH HỢP trên Postgres THẬT: huỷ đơn chờ + webhook SePay + hàng chờ hoàn tiền + xoá tài
// khoản (changelog 0546, migration 0090).
//
// VÌ SAO PHẢI LÀ DB THẬT: chốt chống đua (UPDATE có điều kiện `status = 'pending'`, khoá dòng của
// Postgres), CHECK `payments_cancelled_fields_check`, trigger một chiều của `payment_refunds` và
// `on conflict` — mock `pg` không chứng minh được cái nào.
//
// Job `unit` của CI KHÔNG có Postgres ⇒ tự BỎ QUA khi thiếu `DATABASE_URL`; job `sql-prepare` có
// Postgres 16 đã áp đủ migration nên chạy thật ở đó. Chạy tay: tạo DB,
// `npm run migrate:pg`, rồi
// `DATABASE_URL=... npx vitest run apps/server/src/api/billing/payment-cancel.integration.test.ts`.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Pool } from 'pg'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { cancelPendingPayment, listLivePendingPayments } from '@dhcb/core-billing/paymentCancel'
import {
  listRefunds,
  manualMatchTxnId,
  markNotNeeded,
  markRefunded,
} from '@dhcb/core-billing/paymentRefunds'
import { validateAuth } from '@dhcb/core-auth/security'
import { deleteAccount, hasLivePendingPayment } from '@dhcb/core-personal/accountErasureService'
import { REFUND_REVIEW_REASONS } from '@dhcb/core-contracts/paymentCancel'
import adminPayments from '../admin/admin-payments.js'
import webhook from './payment-webhook.js'

// Chỉ giả phiên đăng nhập admin và giới hạn tần suất; CSDL là thật.
const ADMIN_ID = '00000000-0000-4000-8000-000000000777'
vi.mock('@dhcb/core-auth/security', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dhcb/core-auth/security')>()),
  validateAuth: vi.fn(),
  checkRateLimit: vi.fn(() => Promise.resolve(true)),
}))
vi.mock('@dhcb/core-auth/adminAuth', () => ({ isAdminUser: (id?: string) => id === ADMIN_ID }))

const DATABASE_URL = process.env.DATABASE_URL
// Khoá giả cho test (tên biến tránh mẫu gitleaks `generic-api-key`).
const WEBHOOK_SECRET_FAKE = 'khoa-gia-0546'
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

function code(): string {
  const bytes = randomBytes(8)
  return `DHCB${Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`
}

function txn(): string {
  return `it-0546-${randomBytes(6).toString('hex')}`
}

describe.skipIf(!DATABASE_URL)('huỷ đơn chờ + hàng chờ hoàn tiền (Postgres thật)', () => {
  let pool: Pool

  beforeAll(() => {
    process.env.SEPAY_WEBHOOK_API_KEY = WEBHOOK_SECRET_FAKE
    pool = new Pool({ connectionString: DATABASE_URL, max: 8 })
    vi.mocked(validateAuth).mockResolvedValue({ userId: ADMIN_ID })
  })

  afterAll(async () => {
    await pool.end()
    await getPgPool().end()
  })

  async function newUser(): Promise<string> {
    const email = `pay-0546-${randomBytes(6).toString('hex')}@example.test`
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.users (email, password_hash) values ($1, 'x') returning id`,
      [email],
    )
    const id = rows[0]!.id
    await pool.query(`insert into public.profiles (id, name) values ($1, 'T')`, [id])
    return id
  }

  /** Đơn chờ; `expiresInMin` âm = đã quá hạn bấy nhiêu phút. */
  async function newOrder(
    userId: string,
    opts: { expiresInMin?: number; status?: string } = {},
  ): Promise<{ id: string; code: string }> {
    const c = code()
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.payments (user_id, plan, cycle, amount_vnd, payment_code, expires_at, status, paid_at)
       values ($1, 'vip', 'month', 99000, $2, now() + make_interval(mins => $3), $4,
               case when $4 = 'paid' then now() end)
       returning id`,
      [userId, c, opts.expiresInMin ?? 30, opts.status ?? 'pending'],
    )
    return { id: rows[0]!.id, code: c }
  }

  async function payViaWebhook(paymentCode: string, txnId: string, amount = 99_000) {
    const res = await webhook(
      new Request('http://localhost/api/payment-webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Apikey ${WEBHOOK_SECRET_FAKE}`,
        },
        body: JSON.stringify({
          id: txnId,
          gateway: 'Vietcombank',
          transactionDate: '2026-10-09 14:02:37',
          accountNumber: '0123499999',
          content: `NGUYEN VAN A ${paymentCode}`,
          transferType: 'in',
          transferAmount: amount,
          referenceCode: `REF-${txnId}`,
        }),
      }),
    )
    expect(res.status).toBe(200)
  }

  async function order(id: string) {
    const { rows } = await pool.query<{
      status: string
      cancelled_at: Date | null
      cancel_reason: string | null
      provider_txn_id: string | null
    }>(
      'select status, cancelled_at, cancel_reason, provider_txn_id from public.payments where id = $1',
      [id],
    )
    return rows[0]!
  }

  async function plan(userId: string) {
    const { rows } = await pool.query<{ plan: string | null }>(
      'select plan from public.profiles where id = $1',
      [userId],
    )
    return rows[0]?.plan ?? null
  }

  async function refundsFor(paymentId: string) {
    const { rows } = await pool.query<{
      reason: string
      amount_vnd: string
      status: string
      reference_code: string | null
      gateway: string | null
      receiving_account: string | null
      transaction_date: string | null
    }>('select * from public.payment_refunds where payment_id = $1', [paymentId])
    return rows
  }

  it('huỷ đơn của chính mình: cancelled + thời điểm + lý do; hết chặn xoá; bấm lại idempotent', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    expect(await hasLivePendingPayment(pool, u)).toBe(true)
    expect((await listLivePendingPayments(pool, u)).map((p) => p.id)).toEqual([o.id])

    const first = await cancelPendingPayment(pool, u, o.id)
    expect(first.kind).toBe('cancelled')
    const row = await order(o.id)
    expect(row.status).toBe('cancelled')
    expect(row.cancelled_at).toBeInstanceOf(Date)
    expect(row.cancel_reason).toBe('user_not_transferred')
    expect(await hasLivePendingPayment(pool, u)).toBe(false)
    expect(await listLivePendingPayments(pool, u)).toEqual([])

    const again = await cancelPendingPayment(pool, u, o.id)
    expect(again).toEqual({
      kind: 'already_cancelled',
      cancelledAt: row.cancelled_at!.toISOString(),
    })
  })

  it('huỷ đơn NGƯỜI KHÁC (IDOR) → not_found, đơn nguyên vẹn', async () => {
    const owner = await newUser()
    const attacker = await newUser()
    const o = await newOrder(owner)
    expect(await cancelPendingPayment(pool, attacker, o.id)).toEqual({ kind: 'not_found' })
    expect((await order(o.id)).status).toBe('pending')
  })

  it('đơn đã paid → already_paid; đơn expired → not_cancellable; dữ liệu không đổi', async () => {
    const u = await newUser()
    const paid = await newOrder(u, { status: 'paid' })
    const expired = await newOrder(u, { status: 'expired' })
    expect(await cancelPendingPayment(pool, u, paid.id)).toEqual({ kind: 'already_paid' })
    expect(await cancelPendingPayment(pool, u, expired.id)).toEqual({
      kind: 'not_cancellable',
      status: 'expired',
    })
    expect((await order(paid.id)).status).toBe('paid')
    expect((await order(expired.id)).status).toBe('expired')
  })

  it('CHECK: đơn cancelled thiếu thời điểm/lý do bị Postgres chặn (23514)', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await expect(
      pool.query(`update public.payments set status = 'cancelled' where id = $1`, [o.id]),
    ).rejects.toMatchObject({ code: '23514' })
  })

  it('tiền về SAU khi huỷ → KHÔNG cấp gói, đơn giữ cancelled, đúng MỘT dòng cần hoàn kể cả SePay gửi lại', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await cancelPendingPayment(pool, u, o.id)
    const t = txn()
    await payViaWebhook(o.code, t)
    await payViaWebhook(o.code, t) // retry
    expect(await plan(u)).not.toBe('vip')
    expect((await order(o.id)).status).toBe('cancelled')
    const rows = await refundsFor(o.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      reason: 'cancelled_by_user',
      amount_vnd: '99000',
      status: 'needed',
      reference_code: `REF-${t}`,
      gateway: 'Vietcombank',
      receiving_account: '0123499999',
      transaction_date: '2026-10-09 14:02:37',
    })
    // Không lưu nội dung chuyển khoản (có họ tên người gửi).
    expect(JSON.stringify(rows)).not.toContain('NGUYEN')
  })

  it('đơn còn pending (không huỷ) → webhook cấp VIP như cũ, không vào hàng chờ', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await payViaWebhook(o.code, txn())
    expect((await order(o.id)).status).toBe('paid')
    expect(await plan(u)).toBe('vip')
    expect(await refundsFor(o.id)).toEqual([])
  })

  it('chuyển khoản HAI LẦN (0773): khoản đầu cấp VIP, khoản hai đúng một dòng duplicate_payment; xoá tài khoản xong vẫn đúng', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    const [t1, t2, t3] = [txn(), txn(), txn()]
    await payViaWebhook(o.code, t1)
    const { rows: before } = await pool.query<{ plan_expires_at: Date }>(
      'select plan_expires_at from public.profiles where id = $1',
      [u],
    )
    await payViaWebhook(o.code, t1) // gửi lặp khoản đầu
    expect(await refundsFor(o.id)).toEqual([])
    await payViaWebhook(o.code, t2)
    await payViaWebhook(o.code, t2) // gửi lặp khoản hai
    expect((await refundsFor(o.id)).map((r) => r.reason)).toEqual(['duplicate_payment'])
    expect((await order(o.id)).provider_txn_id).toBe(t1)
    const { rows: after } = await pool.query<{ plan_expires_at: Date }>(
      'select plan_expires_at from public.profiles where id = $1',
      [u],
    )
    expect(after).toEqual(before) // không cộng thêm ngày

    await deleteAccount(pool, u)
    await payViaWebhook(o.code, t1)
    expect(await refundsFor(o.id)).toHaveLength(1)
    await payViaWebhook(o.code, t3)
    expect((await refundsFor(o.id)).map((r) => r.reason)).toEqual([
      'duplicate_payment',
      'duplicate_payment',
    ])
  })

  it('đơn admin khớp tay (mã MANUAL_ hoặc trống) + tiền về → một dòng manual_match_review', async () => {
    for (const manual of [true, false]) {
      const u = await newUser()
      const o = await newOrder(u, { status: 'paid' })
      if (manual) {
        await pool.query('update public.payments set provider_txn_id = $2 where id = $1', [
          o.id,
          manualMatchTxnId(o.id),
        ])
      }
      const t = txn()
      await payViaWebhook(o.code, t)
      await payViaWebhook(o.code, t)
      expect((await refundsFor(o.id)).map((r) => r.reason)).toEqual(['manual_match_review'])
    }
  })

  it('ĐUA (song song thật, 10 đơn, 0773): khác mã → một cấp gói + một dòng chờ; cùng mã → không có dòng chờ', async () => {
    const cases = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const u = await newUser()
        const first = txn()
        return { u, o: await newOrder(u), txns: [first, i % 2 === 0 ? txn() : first] }
      }),
    )
    await Promise.all(cases.flatMap(({ o, txns }) => txns.map((t) => payViaWebhook(o.code, t))))
    for (const { u, o, txns } of cases) {
      expect(await plan(u)).toBe('vip')
      const stored = (await order(o.id)).provider_txn_id
      const { rows } = await pool.query<{ provider_txn_id: string; reason: string }>(
        'select provider_txn_id, reason from public.payment_refunds where payment_id = $1',
        [o.id],
      )
      const lost = [...new Set(txns)].filter((t) => t !== stored)
      expect(rows).toEqual(lost.map((t) => ({ provider_txn_id: t, reason: 'duplicate_payment' })))
    }
  })

  it('huỷ → xoá tài khoản được → tiền về sau đó vẫn vào hàng chờ (lý do "người dùng huỷ")', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await expect(deleteAccount(pool, u)).rejects.toMatchObject({ name: 'PendingPaymentError' })
    await cancelPendingPayment(pool, u, o.id)
    await deleteAccount(pool, u)
    await payViaWebhook(o.code, txn())
    const rows = await refundsFor(o.id)
    expect(rows.map((r) => r.reason)).toEqual(['cancelled_by_user'])
  })

  it('đơn của tài khoản đã xoá (pending quá ân hạn → ẩn danh expired) + tiền về → hàng chờ "tài khoản đã xoá"', async () => {
    const u = await newUser()
    const o = await newOrder(u, { expiresInMin: -25 * 60 }) // quá hạn 25 giờ: không chặn xoá
    await deleteAccount(pool, u)
    await payViaWebhook(o.code, txn())
    expect((await refundsFor(o.id)).map((r) => r.reason)).toEqual(['account_deleted'])
  })

  it('ĐUA (xác định): webhook giữ khoá dòng rồi commit paid → lệnh huỷ chờ, trả already_paid', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    const c = await pool.connect()
    try {
      await c.query('begin')
      await c.query(
        `update public.payments set status = 'paid', paid_at = now(), provider_txn_id = $2
         where id = $1 and status = 'pending'`,
        [o.id, txn()],
      )
      const cancelling = cancelPendingPayment(pool, u, o.id) // bị khoá dòng chặn
      await new Promise((r) => setTimeout(r, 150))
      await c.query('commit')
      expect(await cancelling).toEqual({ kind: 'already_paid' })
    } finally {
      c.release()
    }
    expect((await order(o.id)).status).toBe('paid')
  })

  it('ĐUA (xác định): huỷ giữ khoá dòng, webhook chạy giữa chừng → không cấp gói, vào hàng chờ', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    const c = await pool.connect()
    try {
      await c.query('begin')
      expect((await cancelPendingPayment(c, u, o.id)).kind).toBe('cancelled')
      const paying = payViaWebhook(o.code, txn()) // SELECT thấy pending, UPDATE bị khoá chặn
      await new Promise((r) => setTimeout(r, 150))
      await c.query('commit')
      await paying
    } finally {
      c.release()
    }
    expect(await plan(u)).not.toBe('vip')
    expect((await order(o.id)).status).toBe('cancelled')
    expect((await refundsFor(o.id)).map((r) => r.reason)).toEqual(['cancelled_by_user'])
  })

  it('ĐUA (song song thật, 15 đơn): mỗi đơn đúng MỘT kết cục — hoặc paid+VIP, hoặc cancelled+1 dòng hoàn', async () => {
    const cases = await Promise.all(
      Array.from({ length: 15 }, async () => {
        const u = await newUser()
        return { u, o: await newOrder(u) }
      }),
    )
    await Promise.all(
      cases.flatMap(({ u, o }) => [
        payViaWebhook(o.code, txn()),
        cancelPendingPayment(pool, u, o.id),
      ]),
    )
    for (const { u, o } of cases) {
      const status = (await order(o.id)).status
      const refunds = await refundsFor(o.id)
      if (status === 'paid') {
        expect(await plan(u)).toBe('vip')
        expect(refunds).toEqual([])
      } else {
        expect(status).toBe('cancelled')
        expect(await plan(u)).not.toBe('vip')
        expect(refunds).toHaveLength(1)
      }
    }
  })

  it('sổ hoàn tiền: chỉ needed → refunded; cấm sửa trường khác, cấm quay lại, cấm xoá; đánh dấu lại idempotent', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await cancelPendingPayment(pool, u, o.id)
    await payViaWebhook(o.code, txn())
    const refund = (await listRefunds(pool, 500)).find((r) => r.paymentId === o.id)!
    expect(refund).toMatchObject({ status: 'needed', amountVnd: 99_000, paymentCode: o.code })

    await expect(
      pool.query('update public.payment_refunds set amount_vnd = 1 where id = $1', [refund.id]),
    ).rejects.toThrow(/chỉ được chuyển needed → refunded/)
    await expect(
      pool.query('delete from public.payment_refunds where id = $1', [refund.id]),
    ).rejects.toThrow(/sổ kiểm toán/)

    const admin = u // id admin bất kỳ (không khoá ngoại)
    const marked = await markRefunded(pool, refund.id, admin, 'Đã CK hoàn FT1')
    expect(marked.kind).toBe('marked')
    const again = await markRefunded(pool, refund.id, admin, 'ghi đè?')
    expect(again.kind).toBe('already_refunded')
    const { rows } = await pool.query<{ refund_note: string }>(
      'select refund_note from public.payment_refunds where id = $1',
      [refund.id],
    )
    expect(rows[0]?.refund_note).toBe('Đã CK hoàn FT1')
    await expect(
      pool.query(
        `update public.payment_refunds set status = 'needed', refunded_at = null,
           refunded_by = null, refund_note = null where id = $1`,
        [refund.id],
      ),
    ).rejects.toThrow(/chỉ được chuyển needed → refunded/)
    // Đơn có tiền về không xoá được (chứng từ).
    await expect(
      pool.query('delete from public.payments where id = $1', [o.id]),
    ).rejects.toMatchObject({ code: '23503' })
  })

  /** Đơn khớp tay + một khoản về sau ⇒ một dòng `manual_match_review` đang mở. */
  async function newReview(): Promise<{ user: string; refundId: string }> {
    const user = await newUser()
    const o = await newOrder(user, { status: 'paid' })
    await payViaWebhook(o.code, txn())
    const { rows } = await pool.query<{ id: string }>(
      'select id from public.payment_refunds where payment_id = $1',
      [o.id],
    )
    return { user, refundId: rows[0]!.id }
  }

  async function refundRow(id: string) {
    const { rows } = await pool.query<{
      status: string
      refund_note: string | null
      refunded_by: string | null
      refunded_at: Date | null
    }>(
      'select status, refund_note, refunded_by, refunded_at from public.payment_refunds where id = $1',
      [id],
    )
    return rows[0]!
  }

  it('đối chiếu xong, không phải hoàn (0773): đóng một chiều, đủ ai/khi nào/ghi chú; không sửa, xoá, mở lại hay đổi sang đã hoàn', async () => {
    const { user: admin, refundId } = await newReview()
    expect((await markNotNeeded(pool, refundId, admin, 'Khớp sao kê')).kind).toBe('marked')
    const closed = await refundRow(refundId)
    expect(closed).toMatchObject({
      status: 'not_needed',
      refund_note: 'Khớp sao kê',
      refunded_by: admin,
    })
    expect(closed.refunded_at).toBeInstanceOf(Date)

    expect((await markNotNeeded(pool, refundId, admin, 'ghi đè?')).kind).toBe('already_not_needed')
    expect((await markRefunded(pool, refundId, admin, 'ghi đè?')).kind).toBe('already_not_needed')
    for (const sql of [
      `update public.payment_refunds set refund_note = 'sửa lén' where id = $1`,
      `update public.payment_refunds set status = 'refunded' where id = $1`,
      `update public.payment_refunds set status = 'needed', refunded_at = null,
         refunded_by = null, refund_note = null where id = $1`,
    ]) {
      await expect(pool.query(sql, [refundId])).rejects.toThrow(/chỉ được chuyển needed/)
    }
    await expect(
      pool.query('delete from public.payment_refunds where id = $1', [refundId]),
    ).rejects.toThrow(/sổ kiểm toán/)
    expect(await refundRow(refundId)).toEqual(closed)
  })

  it('khoản đã hoàn không đổi sang "không phải hoàn" được', async () => {
    const { user, refundId } = await newReview()
    await markRefunded(pool, refundId, user, 'Đã CK hoàn')
    expect((await markNotNeeded(pool, refundId, user, 'x')).kind).toBe('already_refunded')
    await expect(
      pool.query(`update public.payment_refunds set status = 'not_needed' where id = $1`, [
        refundId,
      ]),
    ).rejects.toThrow(/chỉ được chuyển needed/)
  })

  it('CSDL chặn đóng thiếu ghi chú/người/thời điểm (23514)', async () => {
    const { user, refundId } = await newReview()
    for (const set of [
      `refunded_at = now(), refunded_by = $2`,
      `refunded_at = now(), refund_note = $2::text`,
      `refunded_by = $2, refund_note = 'x'`,
      `refunded_at = now(), refunded_by = $2, refund_note = ''`,
    ]) {
      await expect(
        pool.query(
          `update public.payment_refunds set status = 'not_needed', ${set} where id = $1`,
          [refundId, user],
        ),
      ).rejects.toMatchObject({ code: '23514' })
    }
    expect((await refundRow(refundId)).status).toBe('needed')
  })

  it('khoản chắc chắn phải hoàn (trùng, đơn huỷ, tài khoản xoá) KHÔNG đóng bằng đường này — cả hàm lẫn SQL trực tiếp', async () => {
    const u = await newUser()
    const o = await newOrder(u, { status: 'paid' })
    for (const reason of ['duplicate_payment', 'cancelled_by_user', 'account_deleted']) {
      const { rows } = await pool.query<{ id: string }>(
        `insert into public.payment_refunds (payment_id, provider_txn_id, amount_vnd, reason)
         values ($1, $2, 99000, $3) returning id`,
        [o.id, txn(), reason],
      )
      const id = rows[0]!.id
      expect(await markNotNeeded(pool, id, u, 'x')).toEqual({ kind: 'reason_not_allowed' })
      await expect(
        pool.query(
          `update public.payment_refunds set status = 'not_needed', refunded_at = now(),
             refunded_by = $2, refund_note = 'x' where id = $1`,
          [id, u],
        ),
      ).rejects.toMatchObject({ code: '23514' })
      expect((await refundRow(id)).status).toBe('needed')
      expect((await markRefunded(pool, id, u, 'Đã CK hoàn')).kind).toBe('marked')
    }
  })

  it('ĐUA (10 khoản): hai admin đóng hai kiểu cùng lúc → đúng một bên thắng, bên thua biết trạng thái thật', async () => {
    const reviews = await Promise.all(Array.from({ length: 10 }, newReview))
    for (const { user, refundId } of reviews) {
      const [refunded, notNeeded] = await Promise.all([
        markRefunded(pool, refundId, user, 'hoàn'),
        markNotNeeded(pool, refundId, user, 'không hoàn'),
      ])
      const { status, refund_note } = await refundRow(refundId)
      expect([refunded.kind, notNeeded.kind, status, refund_note]).toEqual(
        refunded.kind === 'marked'
          ? ['marked', 'already_refunded', 'refunded', 'hoàn']
          : ['already_not_needed', 'marked', 'not_needed', 'không hoàn'],
      )
    }
  })

  it('danh sách: khoản chắc chắn phải hoàn không bị khoản cần đối chiếu mới hơn đẩy khỏi giới hạn', async () => {
    const u = await newUser()
    const o = await newOrder(u, { status: 'paid' })
    // Trong transaction rồi rollback: 100 dòng này không được ở lại CSDL dùng chung.
    const client = await pool.connect()
    try {
      await client.query('begin')
      const must = txn()
      await client.query(
        `insert into public.payment_refunds (payment_id, provider_txn_id, amount_vnd, reason, received_at)
         values ($1, $2, 99000, 'duplicate_payment', now() + interval '1 day')`,
        [o.id, must],
      )
      await client.query(
        `insert into public.payment_refunds (payment_id, provider_txn_id, amount_vnd, reason, received_at)
         select $1, $2 || g, 99000, ($3::text[])[1 + g % 3], now() + interval '2 days'
           from generate_series(1, 100) g`,
        [o.id, `${txn()}-`, [...REFUND_REVIEW_REASONS]],
      )
      const rows = await listRefunds(client, 100)
      expect(rows).toHaveLength(100)
      expect(rows[0]?.providerTxnId).toBe(must)
    } finally {
      await client.query('rollback')
      client.release()
    }
  })

  it('mã giao dịch đã trả cho ĐƠN KHÁC (0773) → không ghi sổ cho đơn này; khoản thừa thật vẫn ghi', async () => {
    const u = await newUser()
    const paidByTxn = await newOrder(u)
    const other = await newOrder(u)
    const manual = await newOrder(u, { status: 'paid' })
    const cancelled = await newOrder(u)
    const t = txn()
    await payViaWebhook(paidByTxn.code, t)
    await payViaWebhook(other.code, txn())
    await payViaWebhook(other.code, t)
    await payViaWebhook(manual.code, t)
    expect(await refundsFor(other.id)).toEqual([])
    expect(await refundsFor(manual.id)).toEqual([])
    expect(await refundsFor(paidByTxn.id)).toEqual([])
    await payViaWebhook(other.code, txn())
    expect((await refundsFor(other.id)).map((r) => r.reason)).toEqual(['duplicate_payment'])
    // Lý do cũ giữ nguyên hành vi: đơn đã huỷ thì mọi khoản về đều vào sổ.
    await cancelPendingPayment(pool, u, cancelled.id)
    await payViaWebhook(cancelled.code, t)
    expect((await refundsFor(cancelled.id)).map((r) => r.reason)).toEqual(['cancelled_by_user'])
  })

  // ── 0777: chuyển thiếu / chuyển muộn ───────────────────────────────────────────────────────
  const reasons = async (paymentId: string) =>
    (await refundsFor(paymentId)).map((r) => r.reason).sort()

  async function manualMatch(paymentId: string, userId: string) {
    const { rows } = await pool.query<{ email: string }>(
      'select email from public.users where id = $1',
      [userId],
    )
    const res = await adminPayments(
      new Request('http://localhost/api/admin-payments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'manual-match', paymentId, email: rows[0]!.email }),
      }),
    )
    return {
      status: res.status,
      body: (await res.json()) as { openRefunds?: number; refundedRefunds?: number },
    }
  }

  /** Chờ tới khi có một phiên khác đang bị khoá chặn — thay cho ngủ một khoảng cố định. */
  async function untilBlocked(sqlLike: string) {
    for (let i = 0; i < 100; i++) {
      const { rowCount } = await pool.query(
        `select 1 from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock' and query like $1`,
        [sqlLike],
      )
      if (rowCount) return
      await new Promise((r) => setTimeout(r, 20))
    }
    throw new Error(`không thấy phiên nào chờ khoá: ${sqlLike}`)
  }

  it.each([
    { label: 'thiếu', amount: 10_000, expiresInMin: 30, reason: 'underpaid_review' },
    { label: 'muộn', amount: 99_000, expiresInMin: -25 * 60, reason: 'late_review' },
    { label: 'muộn và thiếu', amount: 10_000, expiresInMin: -25 * 60, reason: 'late_review' },
  ])(
    'chuyển $label (0777) → một dòng $reason kể cả 5 lần gửi lặp song song; đơn giữ pending, không VIP',
    async ({ amount, expiresInMin, reason }) => {
      const u = await newUser()
      const o = await newOrder(u, { expiresInMin })
      const t = txn()
      await Promise.all(Array.from({ length: 5 }, () => payViaWebhook(o.code, t, amount)))
      const rows = await refundsFor(o.id)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        reason,
        amount_vnd: String(amount),
        status: 'needed',
        reference_code: `REF-${t}`,
      })
      expect(await order(o.id)).toMatchObject({ status: 'pending', provider_txn_id: null })
      expect(await plan(u)).not.toBe('vip')
      const listed = (await listRefunds(pool, 1000)).find((r) => r.providerTxnId === t)
      expect(listed).toMatchObject({ orderAmountVnd: 99_000, orderStatus: 'pending' })
    },
  )

  it('hai khoản thiếu (không cộng dồn) rồi một khoản đủ → cấp VIP bằng khoản đủ, hai dòng thiếu còn mở', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await payViaWebhook(o.code, txn(), 50_000)
    await payViaWebhook(o.code, txn(), 49_000)
    expect((await order(o.id)).status).toBe('pending')
    expect(await plan(u)).not.toBe('vip')
    const full = txn()
    await payViaWebhook(o.code, full)
    expect(await order(o.id)).toMatchObject({ status: 'paid', provider_txn_id: full })
    expect(await plan(u)).toBe('vip')
    expect(await reasons(o.id)).toEqual(['underpaid_review', 'underpaid_review'])
    const mine = (await listRefunds(pool, 1000)).filter((r) => r.paymentId === o.id)
    expect(mine.map((r) => [r.status, r.orderStatus])).toEqual([
      ['needed', 'paid'],
      ['needed', 'paid'],
    ])
  })

  it('khách chuyển thiếu rồi bù cho đủ, admin khớp tay từ cả hai → VIP, báo 2 khoản mở, cả hai đóng "không phải hoàn"', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await payViaWebhook(o.code, txn(), 50_000)
    await payViaWebhook(o.code, txn(), 49_000)
    const match = await manualMatch(o.id, u)
    expect(match).toMatchObject({ status: 200, body: { openRefunds: 2, refundedRefunds: 0 } })
    expect(await plan(u)).toBe('vip')
    for (const r of (await listRefunds(pool, 1000)).filter((x) => x.paymentId === o.id)) {
      expect(r.orderStatus).toBe('paid')
      expect((await markNotNeeded(pool, r.id, u, 'đã tính khi khớp tay')).kind).toBe('marked')
    }
  })

  it('khoản muộn đã đánh dấu hoàn rồi mới khớp tay đơn → vẫn khớp được nhưng admin được báo có khoản đã hoàn', async () => {
    const u = await newUser()
    const o = await newOrder(u, { expiresInMin: -25 * 60 })
    await payViaWebhook(o.code, txn())
    const row = (await listRefunds(pool, 1000)).find((r) => r.paymentId === o.id)
    expect((await markRefunded(pool, row!.id, u, 'đã chuyển trả')).kind).toBe('marked')
    expect(await manualMatch(o.id, u)).toMatchObject({
      status: 200,
      body: { openRefunds: 0, refundedRefunds: 1 },
    })
  })

  it('ĐUA (15 đơn): khoản thiếu và khoản đủ cùng lúc → luôn VIP một lần, khoản thiếu luôn có đúng một dòng', async () => {
    const cases = await Promise.all(
      Array.from({ length: 15 }, async () => {
        const u = await newUser()
        return { u, o: await newOrder(u), short: txn(), full: txn() }
      }),
    )
    await Promise.all(
      cases.flatMap(({ o, short, full }) => [
        payViaWebhook(o.code, short, 10_000),
        payViaWebhook(o.code, full),
      ]),
    )
    for (const { u, o, short, full } of cases) {
      expect(await plan(u)).toBe('vip')
      expect((await order(o.id)).provider_txn_id).toBe(full)
      const { rows } = await pool.query<{ provider_txn_id: string; reason: string }>(
        'select provider_txn_id, reason from public.payment_refunds where payment_id = $1',
        [o.id],
      )
      expect(rows.map((r) => r.provider_txn_id)).toEqual([short])
      expect(['underpaid_review', 'duplicate_payment']).toContain(rows[0]!.reason)
    }
  })

  it('ĐUA (15 đơn): khoản thiếu và lệnh huỷ cùng lúc → đơn luôn huỷ, đúng một dòng', async () => {
    const cases = await Promise.all(
      Array.from({ length: 15 }, async () => {
        const u = await newUser()
        return { u, o: await newOrder(u) }
      }),
    )
    const kinds = await Promise.all(
      cases.flatMap(({ u, o }) => [
        payViaWebhook(o.code, txn(), 10_000).then(() => 'cancelled'),
        cancelPendingPayment(pool, u, o.id).then((r) => r.kind),
      ]),
    )
    expect(new Set(kinds)).toEqual(new Set(['cancelled']))
    for (const { u, o } of cases) {
      expect((await order(o.id)).status).toBe('cancelled')
      expect(await plan(u)).not.toBe('vip')
      const got = await reasons(o.id)
      expect(got).toHaveLength(1)
      expect(['underpaid_review', 'cancelled_by_user']).toContain(got[0])
    }
  })

  it('ĐUA (10 đơn): khoản thiếu và admin khớp tay cùng lúc → khớp tay được, đúng một dòng, số khoản mở báo cho admin khớp với sổ', async () => {
    const cases = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const u = await newUser()
        return { u, o: await newOrder(u) }
      }),
    )
    const results = await Promise.all(
      cases.map(async ({ u, o }) => {
        const [match] = await Promise.all([
          manualMatch(o.id, u),
          payViaWebhook(o.code, txn(), 10_000),
        ])
        return match
      }),
    )
    for (const [i, { u, o }] of cases.entries()) {
      expect(results[i]!.status).toBe(200)
      expect(await order(o.id)).toMatchObject({
        status: 'paid',
        provider_txn_id: manualMatchTxnId(o.id),
      })
      expect(await plan(u)).toBe('vip')
      const got = await reasons(o.id)
      // Ghi trước khi khớp thì admin được báo; ghi sau thì dòng đã mang lý do của đơn khớp tay.
      expect(got).toEqual([
        results[i]!.body.openRefunds === 1 ? 'underpaid_review' : 'manual_match_review',
      ])
    }
  })

  it('ĐUA (xác định): huỷ / khớp tay / xoá tài khoản / trả đủ đang giữ khoá dòng đơn → khoản thiếu chờ rồi ghi lý do theo trạng thái MỚI', async () => {
    const steps: Array<[string, string]> = [
      [
        `update public.payments set status = 'cancelled', cancelled_at = now(),
           cancel_reason = 'user_not_transferred' where id = $1`,
        'cancelled_by_user',
      ],
      [
        `update public.payments set status = 'paid', paid_at = now(),
           provider_txn_id = 'MANUAL_' || $1::text where id = $1::uuid`,
        'manual_match_review',
      ],
      [
        `update public.payments set status = 'paid', paid_at = now(),
           provider_txn_id = 'it-0777-' || $1::text where id = $1::uuid`,
        'duplicate_payment',
      ],
      [
        `update public.payments set user_id = null, anonymized_at = now(), status = 'expired'
           where id = $1`,
        'account_deleted',
      ],
    ]
    for (const [sql, want] of steps) {
      const o = await newOrder(await newUser())
      const c = await pool.connect()
      try {
        await c.query('begin')
        await c.query(sql, [o.id])
        const paying = payViaWebhook(o.code, txn(), 10_000)
        await untilBlocked('select user_id, status, provider_txn_id%')
        await c.query('commit')
        await paying
      } finally {
        await c.query('rollback') // vô hại sau commit; chỉ có việc khi test đỏ giữa chừng
        c.release()
      }
      expect(await reasons(o.id)).toEqual([want])
    }
  })

  it('ĐUA (10 đơn): khoản muộn và xoá tài khoản cùng lúc → cả hai xong, đúng một dòng', async () => {
    const cases = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const u = await newUser()
        return { u, o: await newOrder(u, { expiresInMin: -25 * 60 }) }
      }),
    )
    await Promise.all(
      cases.flatMap(({ u, o }) => [payViaWebhook(o.code, txn()), deleteAccount(pool, u)]),
    )
    for (const { o } of cases) {
      expect((await order(o.id)).status).toBe('expired')
      const got = await reasons(o.id)
      expect(got).toHaveLength(1)
      expect(['late_review', 'account_deleted']).toContain(got[0])
    }
  })

  it('thứ tự khoá: phiên khác vừa ghi sổ cùng mã rồi ghi tiếp cho đúng đơn này → không khoá chéo', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    const other = await newOrder(u)
    const t = txn()
    const insert = `insert into public.payment_refunds (payment_id, provider_txn_id, amount_vnd, reason)
       values ($1, $2, 1000, 'cancelled_by_user')`
    const c = await pool.connect()
    try {
      await c.query('begin')
      await c.query(insert, [other.id, t])
      const paying = payViaWebhook(o.code, t, 10_000) // giữ khoá đơn o, chờ mã t
      await untilBlocked('insert into public.payment_refunds%')
      await c.query(insert, [o.id, txn()]) // khoá ngoại tới đơn o: không được phải chờ
      await c.query('commit')
      await paying
    } finally {
      await c.query('rollback') // vô hại sau commit; chỉ có việc khi test đỏ giữa chừng
      c.release()
    }
    expect(await reasons(o.id)).toEqual(['cancelled_by_user'])
  })

  it('xoá tài khoản của đơn muộn đã có dòng → xoá được, dòng còn nguyên; khoản sau đó là "tài khoản đã xoá"', async () => {
    const u = await newUser()
    const o = await newOrder(u, { expiresInMin: -25 * 60 })
    await payViaWebhook(o.code, txn())
    await deleteAccount(pool, u)
    await payViaWebhook(o.code, txn())
    expect(await reasons(o.id)).toEqual(['account_deleted', 'late_review'])
  })

  it('mã giao dịch của đơn khác (0777): khoản thiếu/muộn mang mã đó → không vào sổ', async () => {
    const u = await newUser()
    const paidOrder = await newOrder(u)
    const t = txn()
    await payViaWebhook(paidOrder.code, t)
    for (const expiresInMin of [30, -25 * 60]) {
      const o = await newOrder(u, { expiresInMin })
      await payViaWebhook(o.code, t, 10_000)
      expect(await refundsFor(o.id)).toEqual([])
      expect((await order(o.id)).status).toBe('pending')
    }
  })

  it('khoản thiếu/muộn đóng được bằng cả hai cách, một chiều như các khoản khác', async () => {
    const u = await newUser()
    for (const expiresInMin of [30, -25 * 60]) {
      const o = await newOrder(u, { expiresInMin })
      await payViaWebhook(o.code, txn(), 10_000)
      await payViaWebhook(o.code, txn(), 20_000)
      const [first, second] = (await listRefunds(pool, 1000)).filter((r) => r.paymentId === o.id)
      expect((await markNotNeeded(pool, first!.id, u, 'đã khớp tay')).kind).toBe('marked')
      expect((await markRefunded(pool, second!.id, u, 'đã hoàn')).kind).toBe('marked')
      expect((await markRefunded(pool, first!.id, u, 'x')).kind).toBe('already_not_needed')
      expect((await markNotNeeded(pool, second!.id, u, 'x')).kind).toBe('already_refunded')
    }
  })

  it('migration 0100: áp lại hai lần không đổi ràng buộc nào', async () => {
    const sql = readFileSync('postgres/migrations/0100_payment_refunds_underpaid_late.sql', 'utf8')
    const constraints = async () =>
      (
        await pool.query(
          `select oid::int, conname, pg_get_constraintdef(oid) as def, convalidated
             from pg_constraint where conrelid = 'public.payment_refunds'::regclass order by conname`,
        )
      ).rows
    const before = await constraints()
    for (let i = 0; i < 2; i++) {
      const c = await pool.connect()
      try {
        await c.query('begin')
        await c.query(sql)
        await c.query('commit')
      } finally {
        c.release()
      }
    }
    expect(await constraints()).toEqual(before)
    expect(before.every((r) => r.convalidated)).toBe(true)
  })

  it('sổ hoàn tiền: TRUNCATE cũng bị chặn — cả trực tiếp lẫn kéo theo qua `truncate payments cascade`', async () => {
    const u = await newUser()
    const o = await newOrder(u)
    await cancelPendingPayment(pool, u, o.id)
    await payViaWebhook(o.code, txn())
    // Chạy trong transaction rồi ROLLBACK: nếu trigger hỏng thì test đỏ mà KHÔNG xoá sạch dữ liệu
    // của các test khác dùng chung CSDL.
    for (const sql of ['truncate public.payment_refunds', 'truncate public.payments cascade']) {
      const client = await pool.connect()
      try {
        await client.query('begin')
        await expect(client.query(sql)).rejects.toThrow(/sổ kiểm toán/)
      } finally {
        await client.query('rollback')
        client.release()
      }
    }
    const { rows } = await pool.query<{ n: string }>(
      'select count(*)::text as n from public.payment_refunds where payment_id = $1',
      [o.id],
    )
    expect(rows[0]?.n).toBe('1')
  })
})
