// api/payment-webhook.ts — SePay gọi endpoint này khi có tiền vào tài khoản ngân hàng. KHÔNG
// có Bearer token của app (SePay không đăng nhập) — xác thực bằng header
// `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>` (xem api/_lib/sepay.ts verifySepayApiKey).
//
// Đọc kỹ trước khi sửa: docs/research/marketing-va-thanh-toan.md (mục [3]) mục "API cần thêm" +
// "Ca lệch" + "Bảo mật". SePay retry tới 7 lần trong 5 giờ cho CÙNG một giao dịch nếu response
// không phải {"success":true} — mọi nhánh xử lý xong đều PHẢI trả success:true, kể cả khi
// không khớp được đơn nào (khớp thất bại là lỗi phía người dùng/dữ liệu, không phải lỗi ta cần
// SePay lặp lại).

import { z } from 'zod'
import type { Pool } from 'pg'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { withTransaction } from '@dhcb/core-db/transaction'
import { logSecurityEvent } from '@dhcb/core-auth/security'
import {
  extractPaymentCode,
  SEPAY_LATE_GRACE_MS,
  verifySepayApiKey,
} from '@dhcb/core-billing/sepay'
import { grantPlanDays } from '@dhcb/core-billing/planGrant'
import { parseDonation } from '@dhcb/core-contracts/donation'
import type { RefundReviewReason } from '@dhcb/core-contracts/paymentCancel'
import {
  recordRefundNeeded,
  refundReasonFor,
  type RecordRefundResult,
  type RefundReason,
  type SepayRefundEvidence,
} from '@dhcb/core-billing/paymentRefunds'
import { CYCLE_DAYS, type PayableCycle, type PayablePlan } from '@dhcb/core-billing/prices'
import { readJsonBody, validateBody } from '@dhcb/core-http/validation'
import { jsonResponse } from '@dhcb/core-http/http'

/**
 * Trường SePay chỉ dùng làm bằng chứng hoàn tiền (changelog 0546). `.catch(null)`: giá trị lạ/quá
 * dài thì bỏ trường đó, KHÔNG làm hỏng cả payload — payload hỏng là mất khớp đơn (nhánh BAD_PAYLOAD).
 */
const evidenceField = (max: number) => z.string().max(max).nullable().optional().catch(null)

const WebhookSchema = z.object({
  id: z.union([z.string(), z.number()]),
  transferType: z.string().optional(),
  transferAmount: z.number(),
  code: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
  gateway: evidenceField(100),
  referenceCode: evidenceField(100),
  // Số tài khoản NHẬN tiền (của ta), không phải của người gửi.
  accountNumber: evidenceField(50),
  transactionDate: evidenceField(40),
})

type PaidRow = { user_id: string; plan: PayablePlan; cycle: PayableCycle; years: number }
/**
 * Kết quả transaction cấp gói: đã cấp · thua race (lần gửi lặp của CÙNG giao dịch xử lý rồi) · đơn vừa
 * bị huỷ/ẩn danh/trả bằng giao dịch KHÁC ngay trước UPDATE (tiền đã vào ⇒ đã ghi hàng chờ hoàn tiền
 * trong cùng transaction).
 */
type WebhookOutcome =
  | { kind: 'paid'; row: PaidRow }
  | { kind: 'raced' }
  | { kind: 'refund'; reason: RefundReason; result: RecordRefundResult }
const RACED: WebhookOutcome = { kind: 'raced' }

function ok(headers: Record<string, string>) {
  return jsonResponse({ success: true }, 200, headers)
}

export default async function handler(req: Request): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, headers)

  const expectedKey = process.env.SEPAY_WEBHOOK_API_KEY
  if (!expectedKey || !verifySepayApiKey(req.headers.get('authorization'), expectedKey)) {
    logSecurityEvent('SEPAY_WEBHOOK_UNAUTHORIZED', 'sepay', {})
    return jsonResponse({ error: 'Unauthorized' }, 401, headers)
  }

  const bodyResult = await readJsonBody(req)
  if (!bodyResult.ok) return ok(headers) // body hỏng không phải ca ta xử lý được — không lặp lại
  const parsed = validateBody(WebhookSchema, bodyResult.raw)
  if (!parsed.ok) {
    logSecurityEvent('SEPAY_WEBHOOK_BAD_PAYLOAD', 'sepay', describeBadPayload(bodyResult.raw))
    return ok(headers)
  }
  const { id, transferType, transferAmount, code, content } = parsed.data
  const txnId = String(id)
  const evidence: SepayRefundEvidence = {
    gateway: parsed.data.gateway ?? null,
    referenceCode: parsed.data.referenceCode ?? null,
    receivingAccount: parsed.data.accountNumber ?? null,
    transactionDate: parsed.data.transactionDate ?? null,
  }

  // Tiền RA khỏi tài khoản không liên quan tới thanh toán gói.
  if (transferType && transferType !== 'in') return ok(headers)

  const paymentCode = extractPaymentCode(code) ?? extractPaymentCode(content)
  if (!paymentCode) {
    const donation = parseDonation(content)
    if (donation && Number.isInteger(transferAmount) && transferAmount > 0) {
      // Chỉ lưu tên ĐÃ CHE. Lỗi CSDL thì ném (500) để SePay gửi lại; mã giao dịch chống ghi trùng.
      await getPgPool().query(
        `insert into public.donations (provider_txn_id, display_name, amount_vnd)
         values ($1, $2, $3)
         on conflict (provider_txn_id) do nothing`,
        [txnId, donation.name, transferAmount],
      )
      return ok(headers)
    }
    logSecurityEvent('SEPAY_WEBHOOK_UNMATCHED', 'sepay', { txnId, transferAmount })
    return ok(headers)
  }

  const pool = getPgPool()
  const { rows } = await pool.query<{
    id: string
    user_id: string | null
    plan: PayablePlan
    cycle: PayableCycle
    amount_vnd: number
    status: string
    years: number
    expires_at: Date | null
    provider_txn_id: string | null
  }>(
    'select id, user_id, plan, cycle, amount_vnd, status, years, expires_at, provider_txn_id from public.payments where payment_code = $1',
    [paymentCode],
  )
  const payment = rows[0]
  if (!payment) {
    logSecurityEvent('SEPAY_WEBHOOK_UNMATCHED', 'sepay', { txnId, paymentCode, transferAmount })
    return ok(headers)
  }

  // Đơn người dùng ĐÃ TỰ HUỶ ("tôi chưa chuyển khoản" — changelog 0546) hoặc của tài khoản ĐÃ XOÁ
  // (ẩn danh hoá — migration 0088, changelog 0533): KHÔNG cấp gói (người dùng đã từ chối / không
  // còn ai để cấp) nhưng tiền ĐÃ VÀO ⇒ ghi hàng chờ hoàn tiền thủ công cho admin. Kiểm TRƯỚC nhánh
  // quá hạn/chuyển thiếu: với đơn đã huỷ, mọi khoản tiền về đều phải hoàn, bất kể thời điểm/số tiền.
  // Đơn ĐÃ TRẢ mà giao dịch này KHÁC mã đã lưu (khách chuyển hai lần — changelog 0773) cũng đi đường
  // này; đơn admin khớp tay thì ghi lý do "cần đối chiếu". Riêng mã giao dịch đang là chứng từ của một
  // ĐƠN KHÁC thì chỉ ghi log (recordRefundNeeded tự kiểm).
  // Lỗi CSDL khi ghi ⇒ NÉM (500) để SePay gửi lại — không được mất dấu vết tiền.
  const earlyRefund = refundReasonFor(payment, txnId)
  if (earlyRefund) {
    const result = await recordRefundNeeded(pool, {
      paymentId: payment.id,
      providerTxnId: txnId,
      amountVnd: transferAmount,
      reason: earlyRefund,
      ...evidence,
    })
    logRefundNeeded(payment.id, txnId, transferAmount, earlyRefund, result, 'select')
    return ok(headers)
  }
  if (payment.status === 'paid') return ok(headers) // SePay gửi lặp cùng giao dịch — idempotent

  // Đơn quá hạn: UI hết hạn sau 30 phút nhưng trước đây server không kiểm — người dùng có thể
  // chuyển khoản NHIỀU THÁNG sau và vẫn được cấp gói với giá đã chốt lúc khuyến mãi (audit
  // 2026-08-24). Cho ân hạn 24h (chuyển khoản liên ngân hàng có thể chậm); quá nữa thì giữ
  // 'pending' và ghi một dòng "cần đối chiếu" cho admin (changelog 0777), KHÔNG tự cấp gói.
  const review = { txnId, transferAmount, expected: payment.amount_vnd, evidence }
  if (
    payment.expires_at &&
    Date.now() > new Date(payment.expires_at).getTime() + SEPAY_LATE_GRACE_MS
  ) {
    const expiresAt = new Date(payment.expires_at).toISOString()
    await recordForReview(pool, payment.id, 'late_review', { ...review, expiresAt })
    return ok(headers)
  }

  if (transferAmount < payment.amount_vnd) {
    // Chuyển thiếu: KHÔNG cấp gói, KHÔNG cộng dồn, giữ 'pending' và ghi một dòng "cần đối chiếu".
    // Không đánh dấu provider_txn_id — nếu người dùng chuyển ĐỦ tiếp theo, đơn này vẫn khớp được
    // (xem mục "Ca lệch" trong đặc tả).
    await recordForReview(pool, payment.id, 'underpaid_review', review)
    return ok(headers)
  }

  try {
    // Hai thao tác dưới đây (đánh dấu payment đã trả, cấp gói) phải cùng
    // thành công hoặc cùng thất bại — nếu grantPlanDays() lỗi SAU KHI đã set status='paid' mà
    // không có transaction, user mất tiền nhưng không được cấp gói, và lần webhook retry sau đó
    // (SePay lặp lại tới 7 lần, cùng mã) sẽ bị chặn ở nhánh `status === 'paid'` phía trên nên KHÔNG
    // tự phục hồi được (phát hiện khi trace luồng payment cho V2-00, xem
    // docs/architecture-v2/V2-00-CRITICAL-FLOWS.md risk register #1).
    const won = await withTransaction(pool, async (client): Promise<WebhookOutcome> => {
      // WHERE status='pending' là chốt CHỐNG TRÙNG chính: 2 webhook song song cho cùng đơn chỉ
      // đúng 1 cái thấy rowCount=1 (Postgres tự khoá dòng khi UPDATE). UNIQUE trên
      // provider_txn_id là lớp chống trùng THỨ HAI cho ca hiếm hơn: cùng txnId khớp nhầm 2 đơn.
      const { rowCount, rows: updated } = await client.query<PaidRow>(
        `update public.payments set status = 'paid', paid_at = now(), provider_txn_id = $2
         where id = $1 and status = 'pending' and user_id is not null
         returning user_id, plan, cycle, years`,
        [payment.id, txnId],
      )
      const row = updated[0]
      if (!rowCount || !row) {
        // Không thắng UPDATE: hoặc lần gửi lặp của CÙNG giao dịch vừa trả xong (bình thường), hoặc
        // giữa SELECT ở trên và UPDATE này đơn vừa bị người dùng huỷ (0546) / bị ẩn danh vì chủ xoá
        // tài khoản (0533) / được trả bằng giao dịch KHÁC hay được admin khớp tay (0773). Các ca sau
        // là TIỀN ĐÃ VÀO mà không cấp gói ⇒ ghi hàng chờ hoàn tiền trong CÙNG transaction.
        // READ COMMITTED: câu này chạy sau khi UPDATE hết chờ khoá nên thấy dữ liệu đã commit.
        const { rows: current } = await client.query<{
          user_id: string | null
          status: string
          provider_txn_id: string | null
        }>('select user_id, status, provider_txn_id from public.payments where id = $1', [
          payment.id,
        ])
        const cur = current[0]
        const reason = cur ? refundReasonFor(cur, txnId) : null
        if (!reason) return RACED
        const result = await recordRefundNeeded(client, {
          paymentId: payment.id,
          providerTxnId: txnId,
          amountVnd: transferAmount,
          reason,
          ...evidence,
        })
        return { kind: 'refund', reason, result }
      }

      // years > 1 CHỈ có ý nghĩa với cycle='year' (mua nhiều năm liền — xem api/checkout.ts).
      const grantDays = CYCLE_DAYS[row.cycle] * (row.cycle === 'year' ? Math.max(1, row.years) : 1)
      await grantPlanDays(row.user_id, row.plan, grantDays, new Date(), client)
      // Chuyển khoản chứng minh thanh toán, không chứng minh sở hữu hộp thư.
      return { kind: 'paid', row }
    })
    if (won.kind === 'raced') return ok(headers) // lần gửi song song cùng giao dịch vừa xử lý xong
    if (won.kind === 'refund') {
      logRefundNeeded(payment.id, txnId, transferAmount, won.reason, won.result, 'update')
      return ok(headers)
    }

    logSecurityEvent('SEPAY_PAYMENT_PAID', 'sepay', {
      paymentId: payment.id,
      userId: won.row.user_id,
      plan: won.row.plan,
      cycle: won.row.cycle,
      txnId,
    })
  } catch (err) {
    if ((err as { code?: string }).code === '23505') return ok(headers) // txnId trùng — đã xử lý
    throw err
  }

  return ok(headers)
}

/**
 * Tóm tắt payload hỏng để log MÀ KHÔNG lộ PII: `content`/`description` của SePay thường chứa họ
 * tên người chuyển ⇒ chỉ ghi danh sách khoá, kiểu dữ liệu và `id` giao dịch (nếu là số/chuỗi).
 */
export function describeBadPayload(raw: unknown): {
  payloadType: string
  keys: string[]
  txnId: string | null
} {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { payloadType: Array.isArray(raw) ? 'array' : typeof raw, keys: [], txnId: null }
  }
  const record = raw as Record<string, unknown>
  const id = record.id
  const txnId = typeof id === 'number' || typeof id === 'string' ? String(id).slice(0, 64) : null
  return { payloadType: 'object', keys: Object.keys(record).slice(0, 50), txnId }
}

/** Tên sự kiện `ORPHANED` (0533), `INSUFFICIENT`, `LATE` giữ nguyên để bộ lọc log cũ vẫn chạy. */
const REFUND_LOG_EVENT: Record<RefundReason, string> = {
  account_deleted: 'SEPAY_PAYMENT_ORPHANED',
  cancelled_by_user: 'SEPAY_PAYMENT_CANCELLED_PAID',
  duplicate_payment: 'SEPAY_PAYMENT_DUPLICATE',
  manual_match_review: 'SEPAY_PAYMENT_AFTER_MANUAL_MATCH',
  underpaid_review: 'SEPAY_PAYMENT_INSUFFICIENT',
  late_review: 'SEPAY_PAYMENT_LATE',
}

/**
 * Log tiền về đơn không cấp gói được. Chỉ id kỹ thuật — không PII. `refundQueued` = đã có dòng ở
 * `payment_refunds`; `duplicate` = SePay gửi lại giao dịch đã ghi (không phải khách chuyển trùng). Mã
 * giao dịch thuộc đơn khác có tên sự kiện riêng: không có dòng nào trong sổ, chỉ còn log này.
 */
function logRefundNeeded(
  paymentId: string,
  txnId: string,
  transferAmount: number,
  reason: RefundReason,
  result: RecordRefundResult,
  stage: 'select' | 'update' | 'lock',
  extra: Record<string, unknown> = {},
): void {
  if (result === 'other_order_receipt') {
    logSecurityEvent('SEPAY_PAYMENT_TXN_OF_OTHER_ORDER', 'sepay', {
      paymentId,
      txnId,
      transferAmount,
      reason,
      refundQueued: false,
      stage,
      ...extra,
    })
    return
  }
  logSecurityEvent(REFUND_LOG_EVENT[reason], 'sepay', {
    paymentId,
    txnId,
    transferAmount,
    refundQueued: true,
    duplicate: result === 'already_recorded',
    stage,
    ...extra,
  })
}

/**
 * Khoản chuyển thiếu/chuyển muộn của đơn vừa đọc thấy chưa trả: để lại MỘT dòng "cần đối chiếu", không
 * đổi đơn (changelog 0777). Lý do ghi vào sổ quyết theo trạng thái đọc lại DƯỚI KHOÁ dòng đơn: giữa
 * SELECT của webhook và lúc này đơn có thể vừa bị huỷ, ẩn danh, được trả hay khớp tay.
 *
 * Thứ tự khoá: chỉ khoá MỘT dòng `payments` rồi mới ghi sổ, không khoá `users`/`profiles` ⇒ không có
 * vòng chờ với cấp gói (payments → profiles), huỷ đơn (payments), khớp tay (payments → profiles), xoá tài
 * khoản (users → payments). `for no key update` chặn mọi UPDATE đơn nhưng KHÔNG chặn khoá `key share` mà
 * khoá ngoại của `payment_refunds` lấy; dùng `for update` thì hai lần gửi cùng giao dịch, một lần ghi sổ
 * không qua khoá này (đơn đã huỷ/đã trả), có thể chờ chéo nhau.
 *
 * Lỗi CSDL thì ghi log rồi NÉM (500) để SePay gửi lại.
 */
async function recordForReview(
  pool: Pool,
  paymentId: string,
  reviewReason: RefundReviewReason,
  input: {
    txnId: string
    transferAmount: number
    expected: number
    expiresAt?: string
    evidence: SepayRefundEvidence
  },
): Promise<void> {
  const { txnId, transferAmount, expected, expiresAt, evidence } = input
  const extra = { expected, got: transferAmount, ...(expiresAt ? { expiresAt } : {}) }
  let recorded: { reason: RefundReason; result: RecordRefundResult } | null
  try {
    recorded = await withTransaction(pool, async (client) => {
      const { rows } = await client.query<{
        user_id: string | null
        status: string
        provider_txn_id: string | null
      }>(
        'select user_id, status, provider_txn_id from public.payments where id = $1 for no key update',
        [paymentId],
      )
      const current = rows[0]
      if (!current) throw new Error('Đơn thanh toán biến mất giữa hai lần đọc')
      const settled = refundReasonFor(current, txnId)
      // `paid` mà không có lý do = chính giao dịch này vừa trả đơn (gửi lặp quanh mốc hết ân hạn).
      if (!settled && current.status === 'paid') return null
      const reason = settled ?? reviewReason
      const result = await recordRefundNeeded(client, {
        paymentId,
        providerTxnId: txnId,
        amountVnd: transferAmount,
        reason,
        ...evidence,
      })
      return { reason, result }
    })
  } catch (err) {
    logSecurityEvent(REFUND_LOG_EVENT[reviewReason], 'sepay', {
      paymentId,
      txnId,
      transferAmount,
      refundQueued: false,
      stage: 'lock',
      ...extra,
    })
    throw err
  }
  if (!recorded) return
  logRefundNeeded(paymentId, txnId, transferAmount, recorded.reason, recorded.result, 'lock', extra)
}

export const config = { runtime: 'edge' }
