// Test /api/admin-payments phần hàng chờ hoàn tiền + đơn người dùng tự huỷ (changelog 0546).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  AdminRefundListSchema,
  REFUND_REVIEW_REASONS,
  RefundReasonSchema,
  RefundStatusSchema,
} from '@dhcb/core-contracts/paymentCancel'
import handler from './admin-payments.js'

vi.mock('@dhcb/core-db/pgPool', () => {
  const query = vi.fn()
  const transactionQuery = vi.fn((sql: string, params?: unknown[]) =>
    ['begin', 'commit', 'rollback'].includes(sql)
      ? Promise.resolve({ rows: [] })
      : query(sql, params),
  )
  const client = { query: transactionQuery, release: vi.fn() }
  const pool = { query, connect: vi.fn(async () => client) }
  return { getPgPool: () => pool }
})

vi.mock('@dhcb/core-auth/security', () => ({
  validateAuth: vi.fn(),
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: vi.fn(() => Promise.resolve(true)),
  logSecurityEvent: vi.fn(),
}))

vi.mock('@dhcb/core-auth/adminAuth', () => ({
  isAdminUser: (userId?: string) => userId === 'a1',
}))

vi.mock('@dhcb/core-billing/planGrant', () => ({
  grantPlanDays: vi.fn(() => Promise.resolve()),
}))

import { getPgPool } from '@dhcb/core-db/pgPool'
import { checkRateLimit, validateAuth, logSecurityEvent } from '@dhcb/core-auth/security'
import { grantPlanDays } from '@dhcb/core-billing/planGrant'

const REFUND_ID = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'
const queryMock = getPgPool().query as unknown as ReturnType<typeof vi.fn>

const post = (body: unknown) =>
  new Request('http://localhost/api/admin-payments', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  queryMock.mockReset()
  vi.mocked(validateAuth).mockResolvedValue({ userId: 'a1' })
})

describe('GET ?view=refunds', () => {
  it('admin → danh sách, việc CHƯA hoàn lên đầu, bigint số tiền thành number', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: REFUND_ID,
          payment_id: 'p1',
          payment_code: 'DHCB7K2M9QRT',
          provider: 'sepay',
          provider_txn_id: '92704',
          amount_vnd: '99000',
          reason: 'cancelled_by_user',
          gateway: 'Vietcombank',
          reference_code: 'MBVCB.1',
          receiving_account: '0123',
          transaction_date: '2026-10-09 14:02:37',
          received_at: new Date('2026-10-09T07:02:40Z'),
          status: 'needed',
          refunded_at: null,
          refunded_by: null,
          refund_note: null,
          order_amount_vnd: 120_000,
          order_status: 'cancelled',
        },
      ],
    })
    const res = await handler(new Request('http://localhost/api/admin-payments?view=refunds'))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { refunds: Array<Record<string, unknown>> }
    expect(body.refunds[0]).toMatchObject({
      id: REFUND_ID,
      amountVnd: 99_000,
      reason: 'cancelled_by_user',
      referenceCode: 'MBVCB.1',
      receivedAt: '2026-10-09T07:02:40.000Z',
      status: 'needed',
      orderAmountVnd: 120_000,
      orderStatus: 'cancelled',
    })
    // Giao diện từ chối cả danh sách nếu lệch hợp đồng ⇒ phản hồi thật phải qua đúng schema đó.
    expect(AdminRefundListSchema.safeParse(body).success).toBe(true)
    const sql = String(queryMock.mock.calls[0]?.[0])
    expect(sql).toContain(
      'order by r.status asc, (r.reason = any($2::text[])) asc, r.received_at desc',
    )
  })

  it('không phải admin → 403, không đọc CSDL', async () => {
    vi.mocked(validateAuth).mockResolvedValueOnce({ userId: 'u1' })
    const res = await handler(new Request('http://localhost/api/admin-payments?view=refunds'))
    expect(res.status).toBe(403)
    expect(queryMock).not.toHaveBeenCalled()
  })
})

describe('lý do hoàn tiền — CSDL và hợp đồng khớp nhau', () => {
  const REVIEW_MIGRATION = 'postgres/migrations/0100_payment_refunds_underpaid_late.sql'

  it('CHECK "không phải hoàn" ở migration 0100 cho đúng các lý do của REFUND_REVIEW_REASONS', () => {
    const sql = readFileSync(REVIEW_MIGRATION, 'utf8')
    const list = /^\s*and reason in \(([^)]*)\)/m.exec(sql)?.[1] ?? ''
    const inDb = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
    expect(inDb.sort()).toEqual([...REFUND_REVIEW_REASONS].sort())
  })

  it('CHECK ở migration 0100 liệt kê đúng các lý do của RefundReasonSchema', () => {
    const sql = readFileSync(REVIEW_MIGRATION, 'utf8')
    const list = /^\s*check \(reason in \(([^)]*)\)\)/m.exec(sql)?.[1] ?? ''
    const inDb = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
    expect(inDb.sort()).toEqual([...RefundReasonSchema.options].sort())
  })

  it('CHECK trạng thái ở migration 0099 liệt kê đúng RefundStatusSchema; needed xếp đầu theo chữ cái', () => {
    const sql = readFileSync('postgres/migrations/0099_payment_refunds_duplicate.sql', 'utf8')
    const list = /^\s*check \(status in \(([^)]*)\)\)/m.exec(sql)?.[1] ?? ''
    const inDb = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
    expect(inDb.sort()).toEqual([...RefundStatusSchema.options].sort())
    // listRefunds dựa vào `status asc` để đưa việc chưa xử lý lên đầu.
    expect(inDb[0]).toBe('needed')
  })
})

describe('POST mark-refunded', () => {
  it('đánh dấu một chiều needed → refunded, ghi admin + ghi chú, log kiểm toán', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ refunded_at: new Date('2026-10-09T08:00:00Z') }],
      rowCount: 1,
    })
    const res = await handler(
      post({ action: 'mark-refunded', refundId: REFUND_ID, note: '  Đã CK hoàn FT123  ' }),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, alreadyRefunded: false })
    const [sql, params] = queryMock.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain("where id = $1 and status = 'needed'")
    expect(params).toEqual([REFUND_ID, 'a1', 'Đã CK hoàn FT123'])
    expect(logSecurityEvent).toHaveBeenCalledWith(
      'PAYMENT_REFUND_MARKED',
      expect.anything(),
      expect.objectContaining({ refundId: REFUND_ID, admin: 'a1' }),
    )
  })

  it('bấm lại khi đã hoàn → 200 alreadyRefunded, KHÔNG ghi đè, không log lại', async () => {
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 }).mockResolvedValueOnce({
      rows: [{ status: 'refunded', refunded_at: new Date('2026-10-09T08:00:00Z') }],
    })
    const res = await handler(post({ action: 'mark-refunded', refundId: REFUND_ID, note: 'x' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      alreadyRefunded: true,
      refundedAt: '2026-10-09T08:00:00.000Z',
    })
    expect(logSecurityEvent).not.toHaveBeenCalledWith(
      'PAYMENT_REFUND_MARKED',
      expect.anything(),
      expect.anything(),
    )
  })

  it('không có khoản này → 404', async () => {
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 }).mockResolvedValueOnce({ rows: [] })
    const res = await handler(post({ action: 'mark-refunded', refundId: REFUND_ID, note: 'x' }))
    expect(res.status).toBe(404)
  })

  it.each([
    { label: 'ghi chú rỗng', note: '   ' },
    { label: 'ghi chú quá dài', note: 'x'.repeat(501) },
  ])('$label → 400, không đụng CSDL', async ({ note }) => {
    const res = await handler(post({ action: 'mark-refunded', refundId: REFUND_ID, note }))
    expect(res.status).toBe(400)
    expect(queryMock).not.toHaveBeenCalled()
  })

  it('người không phải admin → 403', async () => {
    vi.mocked(validateAuth).mockResolvedValueOnce({ userId: 'u1' })
    const res = await handler(post({ action: 'mark-refunded', refundId: REFUND_ID, note: 'x' }))
    expect(res.status).toBe(403)
    expect(queryMock).not.toHaveBeenCalled()
  })
})

describe('POST mark-not-needed — đã đối chiếu, không phải hoàn', () => {
  const closedAt = new Date('2026-10-09T08:00:00Z')
  const closeIt = (note = 'Khớp sao kê') =>
    handler(post({ action: 'mark-not-needed', refundId: REFUND_ID, note }))

  it('đóng dòng, ghi admin + ghi chú, log kiểm toán riêng (không lẫn với đã hoàn)', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ refunded_at: closedAt }], rowCount: 1 })
    const res = await closeIt('  Khớp sao kê  ')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      ok: true,
      alreadyClosed: false,
      closedAt: closedAt.toISOString(),
    })
    expect(queryMock.mock.calls[0]?.[1]).toEqual([
      REFUND_ID,
      'a1',
      'Khớp sao kê',
      [...REFUND_REVIEW_REASONS],
    ])
    expect(vi.mocked(logSecurityEvent).mock.calls).toEqual([
      ['PAYMENT_REFUND_NOT_NEEDED', undefined, { refundId: REFUND_ID, admin: 'a1' }].map((v) =>
        v === undefined ? expect.anything() : v,
      ),
    ])
  })

  it('bấm lại → 200 alreadyClosed, không ghi đè, không log lại', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ status: 'not_needed', refunded_at: closedAt }] })
    const res = await closeIt()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      alreadyClosed: true,
      closedAt: closedAt.toISOString(),
    })
    expect(logSecurityEvent).not.toHaveBeenCalled()
  })

  it.each([
    { label: 'khoản chắc chắn phải hoàn', row: { status: 'needed', refunded_at: null } },
    { label: 'khoản đã hoàn', row: { status: 'refunded', refunded_at: closedAt } },
  ])('$label → 409, không log', async ({ row }) => {
    queryMock
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [row] })
    expect((await closeIt()).status).toBe(409)
    expect(logSecurityEvent).not.toHaveBeenCalled()
  })

  it('ngược lại: đánh dấu đã hoàn một khoản đã đóng "không phải hoàn" → 409, không log', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ status: 'not_needed', refunded_at: closedAt }] })
    const res = await handler(post({ action: 'mark-refunded', refundId: REFUND_ID, note: 'x' }))
    expect(res.status).toBe(409)
    expect(logSecurityEvent).not.toHaveBeenCalled()
  })

  it('không có khoản này → 404', async () => {
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 }).mockResolvedValueOnce({ rows: [] })
    expect((await closeIt()).status).toBe(404)
  })

  it.each(['   ', 'x'.repeat(501)])('ghi chú rỗng/quá dài → 400, không đụng CSDL', async (note) => {
    expect((await closeIt(note)).status).toBe(400)
    expect(queryMock).not.toHaveBeenCalled()
  })

  it('không phải admin → 403; chưa đăng nhập → 401; quá giới hạn tần suất → 429; đều không đụng CSDL', async () => {
    vi.mocked(validateAuth).mockResolvedValueOnce({ userId: 'u1' })
    expect((await closeIt()).status).toBe(403)
    vi.mocked(validateAuth).mockResolvedValueOnce(null)
    expect((await closeIt()).status).toBe(401)
    vi.mocked(checkRateLimit).mockResolvedValueOnce(false)
    expect((await closeIt()).status).toBe(429)
    expect(queryMock).not.toHaveBeenCalled()
  })
})

describe('manual-match đơn người dùng đã tự huỷ', () => {
  it('→ 400, KHÔNG update, KHÔNG cấp gói (tiền về nằm ở hàng chờ hoàn)', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: 'u99' }] })
    queryMock.mockResolvedValueOnce({
      rows: [
        { status: 'cancelled', cycle: 'month', years: 1, user_id: 'u99', anonymized_at: null },
      ],
    })
    const res = await handler(
      post({
        action: 'manual-match',
        paymentId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        email: 'buyer@example.com',
      }),
    )
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('tự huỷ')
    expect(grantPlanDays).not.toHaveBeenCalled()
    const sqls = queryMock.mock.calls.map(([sql]) => String(sql))
    expect(sqls.some((sql) => sql.includes('update public.payments'))).toBe(false)
  })

  it('lớp phòng thủ 2: câu UPDATE loại trừ cả paid lẫn cancelled', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: 'u99' }] })
    queryMock.mockResolvedValueOnce({
      rows: [{ status: 'pending', cycle: 'month', years: 1, user_id: 'u99', anonymized_at: null }],
    })
    queryMock.mockResolvedValueOnce({ rows: [], rowCount: 0 })
    const res = await handler(
      post({
        action: 'manual-match',
        paymentId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        email: 'buyer@example.com',
      }),
    )
    expect(res.status).toBe(409)
    expect(String(queryMock.mock.calls[2]?.[0])).toContain("status not in ('paid', 'cancelled')")
  })

  it('lọc danh sách theo status=cancelled được chấp nhận', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] })
    const res = await handler(new Request('http://localhost/api/admin-payments?status=cancelled'))
    expect(res.status).toBe(200)
    expect(queryMock.mock.calls[0]?.[1]).toEqual(['cancelled'])
    expect(String(queryMock.mock.calls[0]?.[0])).toContain('cancelled_at')
  })
})

// 0777: khớp tay từ một khoản thiếu/muộn không tự đóng dòng trong sổ — admin phải được nhắc.
describe('manual-match khi đơn còn khoản chưa đóng trong sổ', () => {
  it.each([
    { open: 2, refunded: 0, note: /Còn 2 khoản .*Cần đối chiếu.* chưa đóng.*cộng nhiều khoản/ },
    // Khoản đã chuyển trả khách mà nay cấp gói: sổ biết thì phải nói, không im lặng.
    { open: 0, refunded: 1, note: /1 khoản của đơn này đã đánh dấu "Đã hoàn tiền"/ },
    { open: 0, refunded: 0, note: null },
  ])('còn $open khoản mở, $refunded khoản đã hoàn → lời nhắc tương ứng', async (c) => {
    const { open, refunded, note } = c
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: 'u99' }] })
      .mockResolvedValueOnce({
        rows: [
          { status: 'pending', cycle: 'month', years: 1, user_id: 'u99', anonymized_at: null },
        ],
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ open, refunded }] })
    const res = await handler(
      post({
        action: 'manual-match',
        paymentId: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        email: 'buyer@example.com',
      }),
    )
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      message: string
      openRefunds: number
      refundedRefunds: number
    }
    expect(body).toMatchObject({ openRefunds: open, refundedRefunds: refunded })
    if (note) expect(body.message).toMatch(note)
    if (!open) expect(body.message).not.toContain('Cần đối chiếu')
    if (!refunded) expect(body.message).not.toContain('Đã hoàn tiền')
    // Không tự đóng dòng nào.
    expect(
      queryMock.mock.calls.some(([q]) => /update public\.payment_refunds/.test(String(q))),
    ).toBe(false)
  })
})
