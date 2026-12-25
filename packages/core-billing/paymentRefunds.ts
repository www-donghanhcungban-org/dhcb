// packages/core-billing/paymentRefunds.ts — Hàng chờ HOÀN TIỀN THỦ CÔNG cho tiền SePay về đơn đã
// huỷ, đã ẩn danh (tài khoản đã xoá), ĐÃ TRẢ bằng giao dịch khác (khách chuyển hai lần), hoặc khoản
// chuyển thiếu/chuyển muộn cần đối chiếu.
// Đặc tả: docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md (changelog 0546, bổ sung ⑦ 0773, ⑧ 0777).
// Bảng `public.payment_refunds` (migration 0090, lý do mới ở 0099 và 0100). Ý nghĩa từng lý do và danh
// sách "cần đối chiếu": `RefundReasonSchema`, `REFUND_REVIEW_REASONS` ở core-contracts/paymentCancel.ts.
//
// Nguyên tắc:
//   - Webhook KHÔNG cấp gói cho các đơn này (người dùng đã từ chối / không còn tài khoản) nhưng
//     TIỀN ĐÃ VÀO ⇒ phải có một dòng cho admin xử lý, không chỉ một dòng log dễ trôi.
//   - Chỉ lưu thông tin SePay cần cho hoàn tiền; KHÔNG lưu nội dung chuyển khoản (thường chứa họ
//     tên người gửi) — admin tra sao kê ngân hàng theo `reference_code`.
//   - Idempotent theo (provider, provider_txn_id): SePay retry tới 7 lần ⇒ đúng một dòng.
//   - Đóng dòng là chuyển MỘT CHIỀU needed → refunded, hoặc needed → not_needed (đã đối chiếu, không
//     phải hoàn — chỉ cho lý do cần đối chiếu). Trigger + CHECK của CSDL canh; ghi ai/khi nào/ghi
//     chú ⇒ chính dòng đó là bản ghi kiểm toán.

import type { Pool, PoolClient } from 'pg'
import {
  REFUND_REVIEW_REASONS,
  type RefundOrderStatus,
  type RefundReason,
} from '@dhcb/core-contracts/paymentCancel'

export type { RefundReason }

/** Khớp CHECK `payment_refunds.status`: chưa xử lý · đã hoàn · đã đối chiếu, không phải hoàn. */
export type RefundStatus = 'needed' | 'refunded' | 'not_needed'

const MANUAL_TXN_PREFIX = 'MANUAL_'

/** Mã thay cho mã giao dịch ngân hàng khi admin khớp tay (`/api/admin-payments` manual-match). */
export function manualMatchTxnId(paymentId: string): string {
  return `${MANUAL_TXN_PREFIX}${paymentId}`
}

/** Trường lấy từ payload SePay — null khi payload không có. */
export interface SepayRefundEvidence {
  gateway: string | null
  referenceCode: string | null
  receivingAccount: string | null
  transactionDate: string | null
}

export interface RecordRefundInput extends SepayRefundEvidence {
  paymentId: string
  providerTxnId: string
  amountVnd: number
  reason: RefundReason
}

/**
 * Đơn ở trạng thái này mà giao dịch `incomingTxnId` vẫn về ⇒ phải để lại một dòng ở hàng chờ (không
 * cấp gói). Trả null nếu KHÔNG phải ca đó. Ưu tiên `cancelled` (người dùng chủ động từ chối) trước
 * "tài khoản đã xoá": một đơn đã huỷ rồi chủ tài khoản xoá luôn vẫn là "người dùng huỷ".
 *
 * Đơn `paid` thì so mã giao dịch: trùng mã đã lưu = SePay gửi lặp (null); khác mã = khoản thừa; đơn
 * khớp tay (mã `MANUAL_…` hoặc trống) = chưa rõ, cần đối chiếu. Tài khoản đã xoá sau khi trả không
 * đổi kết quả: ẩn danh hoá giữ nguyên `provider_txn_id`.
 */
export function refundReasonFor(
  payment: { status: string; user_id: string | null; provider_txn_id: string | null },
  incomingTxnId: string,
): RefundReason | null {
  if (payment.status === 'paid') {
    const paidTxnId = payment.provider_txn_id
    if (paidTxnId === incomingTxnId) return null
    if (!paidTxnId || paidTxnId.startsWith(MANUAL_TXN_PREFIX)) return 'manual_match_review'
    return 'duplicate_payment'
  }
  if (payment.status === 'cancelled') return 'cancelled_by_user'
  if (payment.user_id === null) return 'account_deleted'
  return null
}

// Mã giao dịch đang là chứng từ của một ĐƠN KHÁC thì tiền đã được tính cho đơn kia, không phải khoản
// thừa/thiếu/muộn của đơn này ⇒ không ghi. Kiểm và ghi trong cùng một câu. Riêng đơn huỷ và tài khoản đã
// xoá ghi vô điều kiện (hai lý do này phải khớp `writesUnconditionally`).
const INSERT_SQL = `insert into public.payment_refunds
     (payment_id, provider, provider_txn_id, amount_vnd, reason,
      gateway, reference_code, receiving_account, transaction_date)
   select $1::uuid, 'sepay', $2::text, $3::bigint, $4::text, $5::text, $6::text, $7::text, $8::text
    where $4::text in ('cancelled_by_user', 'account_deleted')
       or not exists (
         select 1 from public.payments p where p.provider_txn_id = $2::text and p.id <> $1::uuid
       )
   on conflict (provider, provider_txn_id) do nothing
   returning id`

const writesUnconditionally = (reason: RefundReason): boolean =>
  reason === 'cancelled_by_user' || reason === 'account_deleted'

const RECORDED_SQL = `select exists (
     select 1 from public.payment_refunds where provider = 'sepay' and provider_txn_id = $1
   ) as recorded`

/**
 * Chuẩn hoá số tiền SePay báo về thành số nguyên VND không âm cho cột `amount_vnd`
 * (bigint, CHECK >= 0). Schema webhook nhận `z.number()` nên về lý thuyết có thể là số lẻ/âm/rất
 * lớn — ghi thẳng thì INSERT lỗi 22P02/23514/22003 ⇒ 500 ⇒ SePay hết 7 lần thử là MẤT dấu vết
 * tiền. Thà ghi một dòng số tiền đã chỉnh (admin đối chiếu sao kê theo `reference_code`) còn hơn
 * không có dòng nào. `adjusted=true` khi số đã bị đổi so với số gốc.
 */
export function normalizeRefundAmount(raw: number): { amountVnd: number; adjusted: boolean } {
  const rounded = Number.isFinite(raw) ? Math.round(raw) : 0
  const amountVnd = Math.min(Math.max(rounded, 0), Number.MAX_SAFE_INTEGER)
  return { amountVnd, adjusted: amountVnd !== raw }
}

export type RecordRefundResult =
  | 'created'
  /** SePay gửi lại giao dịch đã có dòng trong sổ. */
  | 'already_recorded'
  /** Mã giao dịch đang là chứng từ của một đơn khác ⇒ không ghi sổ. */
  | 'other_order_receipt'

/**
 * Ghi một khoản cần hoàn tiền. Không tạo dòng mới thì trả lý do — không phải lỗi. Lỗi CSDL thì NÉM:
 * webhook trả 5xx để SePay gửi lại, không nuốt mất dấu vết tiền đã vào.
 */
export async function recordRefundNeeded(
  db: Pool | PoolClient,
  input: RecordRefundInput,
): Promise<RecordRefundResult> {
  const { amountVnd, adjusted } = normalizeRefundAmount(input.amountVnd)
  if (adjusted) {
    // Chỉ id kỹ thuật + số tiền gốc — không PII. Dòng vẫn được ghi để không mất dấu vết tiền.
    console.warn('[payment_refunds] số tiền SePay bất thường, đã chuẩn hoá trước khi ghi', {
      paymentId: input.paymentId,
      providerTxnId: input.providerTxnId,
      rawAmount: input.amountVnd,
      recordedAmountVnd: amountVnd,
    })
  }
  const res = await db.query(INSERT_SQL, [
    input.paymentId,
    input.providerTxnId,
    amountVnd,
    input.reason,
    input.gateway,
    input.referenceCode,
    input.receivingAccount,
    input.transactionDate,
  ])
  if (res.rowCount === 1) return 'created'
  if (writesUnconditionally(input.reason)) return 'already_recorded'
  // Sổ cấm xoá dòng nên đọc sau vẫn đúng: có dòng = gửi lặp, không có = bị điều kiện NOT EXISTS chặn.
  const { rows } = await db.query<{ recorded: boolean }>(RECORDED_SQL, [input.providerTxnId])
  return rows[0]?.recorded ? 'already_recorded' : 'other_order_receipt'
}

/** Một dòng hàng chờ hoàn tiền cho màn admin — khớp `AdminRefundRowSchema` ở core-contracts. */
export interface RefundRow {
  id: string
  paymentId: string
  paymentCode: string
  provider: string
  providerTxnId: string
  amountVnd: number
  reason: RefundReason
  gateway: string | null
  referenceCode: string | null
  receivingAccount: string | null
  transactionDate: string | null
  receivedAt: string
  status: RefundStatus
  /** Thời điểm/người/ghi chú ĐÓNG dòng — dùng chung cho `refunded` và `not_needed`. */
  refundedAt: string | null
  refundedBy: string | null
  refundNote: string | null
  /** Số tiền và trạng thái HIỆN TẠI của đơn (đọc từ `payments` lúc liệt kê). */
  orderAmountVnd: number
  orderStatus: RefundOrderStatus
}

const LIST_SQL = `select r.id, r.payment_id, p.payment_code, r.provider, r.provider_txn_id,
          r.amount_vnd, r.reason, r.gateway, r.reference_code, r.receiving_account,
          r.transaction_date, r.received_at, r.status, r.refunded_at, r.refunded_by, r.refund_note,
          p.amount_vnd as order_amount_vnd, p.status as order_status
   from public.payment_refunds r
   join public.payments p on p.id = r.payment_id
   order by r.status asc, (r.reason = any($2::text[])) asc, r.received_at desc
   limit $1`
// Thứ tự: 'needed' < 'not_needed' < 'refunded' theo chữ cái ⇒ `status asc` đưa việc CHƯA làm lên đầu mà
// vẫn dùng được chỉ mục trên cột (biểu thức `(status = 'needed') desc` thì không). Thêm trạng thái mới
// vào CHECK của bảng thì phải xem lại thứ tự này. Trong việc chưa làm, khoản chắc chắn phải hoàn đứng
// trước khoản cần đối chiếu ⇒ giới hạn số dòng cắt khoản cần đối chiếu trước.

/** Danh sách cho admin: việc CHƯA làm lên đầu, khoản chắc chắn phải hoàn trước khoản cần đối chiếu. */
export async function listRefunds(db: Pool | PoolClient, limit = 100): Promise<RefundRow[]> {
  const { rows } = await db.query<{
    id: string
    payment_id: string
    payment_code: string
    provider: string
    provider_txn_id: string
    amount_vnd: string | number
    reason: RefundReason
    gateway: string | null
    reference_code: string | null
    receiving_account: string | null
    transaction_date: string | null
    received_at: Date
    status: RefundStatus
    refunded_at: Date | null
    refunded_by: string | null
    refund_note: string | null
    order_amount_vnd: number
    order_status: RefundOrderStatus
  }>(LIST_SQL, [limit, [...REFUND_REVIEW_REASONS]])
  return rows.map((r) => ({
    id: r.id,
    paymentId: r.payment_id,
    paymentCode: r.payment_code,
    provider: r.provider,
    providerTxnId: r.provider_txn_id,
    // bigint về dạng chuỗi qua `pg` — số tiền VNĐ nằm xa ngoài vùng mất chính xác của Number.
    amountVnd: Number(r.amount_vnd),
    reason: r.reason,
    gateway: r.gateway,
    referenceCode: r.reference_code,
    receivingAccount: r.receiving_account,
    transactionDate: r.transaction_date,
    receivedAt: new Date(r.received_at).toISOString(),
    status: r.status,
    refundedAt: r.refunded_at ? new Date(r.refunded_at).toISOString() : null,
    refundedBy: r.refunded_by,
    refundNote: r.refund_note,
    orderAmountVnd: r.order_amount_vnd,
    orderStatus: r.order_status,
  }))
}

export type MarkRefundedOutcome =
  | { kind: 'marked'; refundedAt: string }
  /** Đã đánh dấu từ trước — idempotent, KHÔNG ghi đè người/thời điểm/ghi chú cũ. */
  | { kind: 'already_refunded'; refundedAt: string }
  /** Đã đóng là "không phải hoàn" — không đổi lại được. */
  | { kind: 'already_not_needed'; closedAt: string }
  | { kind: 'not_found' }

const MARK_SQL = `update public.payment_refunds
   set status = 'refunded', refunded_at = now(), refunded_by = $2, refund_note = $3
   where id = $1 and status = 'needed'
   returning refunded_at`

const READ_REFUND_SQL = 'select status, refunded_at from public.payment_refunds where id = $1'

/** Admin xác nhận đã hoàn tiền. Cập nhật có điều kiện ⇒ hai admin bấm cùng lúc chỉ một bản ghi. */
export async function markRefunded(
  db: Pool | PoolClient,
  refundId: string,
  adminUserId: string,
  note: string,
): Promise<MarkRefundedOutcome> {
  const res = await db.query<{ refunded_at: Date }>(MARK_SQL, [refundId, adminUserId, note])
  const row = res.rows[0]
  if (res.rowCount === 1 && row) {
    return { kind: 'marked', refundedAt: new Date(row.refunded_at).toISOString() }
  }
  const cur = await db.query<{ status: RefundStatus; refunded_at: Date | null }>(READ_REFUND_SQL, [
    refundId,
  ])
  const c = cur.rows[0]
  if (c?.status === 'refunded' && c.refunded_at) {
    return { kind: 'already_refunded', refundedAt: new Date(c.refunded_at).toISOString() }
  }
  if (c?.status === 'not_needed' && c.refunded_at) {
    return { kind: 'already_not_needed', closedAt: new Date(c.refunded_at).toISOString() }
  }
  return { kind: 'not_found' }
}

export type MarkNotNeededOutcome =
  | { kind: 'marked'; closedAt: string }
  /** Đã đóng từ trước — idempotent, KHÔNG ghi đè người/thời điểm/ghi chú cũ. */
  | { kind: 'already_not_needed'; closedAt: string }
  | { kind: 'already_refunded' }
  /** Khoản chắc chắn phải hoàn (trùng, đơn huỷ, tài khoản xoá) — chỉ đóng được bằng "đã hoàn". */
  | { kind: 'reason_not_allowed' }
  | { kind: 'not_found' }

const MARK_NOT_NEEDED_SQL = `update public.payment_refunds
   set status = 'not_needed', refunded_at = now(), refunded_by = $2, refund_note = $3
   where id = $1 and status = 'needed' and reason = any($4::text[])
   returning refunded_at`

/**
 * Admin đã đối chiếu sao kê và kết luận KHÔNG phải hoàn. Cập nhật có điều kiện như `markRefunded` ⇒ hai
 * admin đóng hai kiểu cùng lúc thì chỉ một bên ghi được, bên kia nhận trạng thái thật.
 */
export async function markNotNeeded(
  db: Pool | PoolClient,
  refundId: string,
  adminUserId: string,
  note: string,
): Promise<MarkNotNeededOutcome> {
  const res = await db.query<{ refunded_at: Date }>(MARK_NOT_NEEDED_SQL, [
    refundId,
    adminUserId,
    note,
    [...REFUND_REVIEW_REASONS],
  ])
  const row = res.rows[0]
  if (res.rowCount === 1 && row) {
    return { kind: 'marked', closedAt: new Date(row.refunded_at).toISOString() }
  }
  const cur = await db.query<{ status: RefundStatus; refunded_at: Date | null }>(READ_REFUND_SQL, [
    refundId,
  ])
  const c = cur.rows[0]
  if (c?.status === 'not_needed' && c.refunded_at) {
    return { kind: 'already_not_needed', closedAt: new Date(c.refunded_at).toISOString() }
  }
  if (c?.status === 'refunded') return { kind: 'already_refunded' }
  if (c?.status === 'needed') return { kind: 'reason_not_allowed' }
  return { kind: 'not_found' }
}

/**
 * Số khoản CHƯA đóng và số khoản ĐÃ HOÀN cho khách của một đơn. Gọi trong transaction khớp tay, sau khi đã khoá dòng đơn: webhook ghi
 * khoản thiếu/muộn cũng khoá dòng đó nên con số không bỏ sót khoản đang ghi dở.
 */
export async function countRefunds(
  db: Pool | PoolClient,
  paymentId: string,
): Promise<{ open: number; refunded: number }> {
  const { rows } = await db.query<{ open: number; refunded: number }>(
    `select count(*) filter (where status = 'needed')::int as open,
            count(*) filter (where status = 'refunded')::int as refunded
       from public.payment_refunds where payment_id = $1`,
    [paymentId],
  )
  return rows[0] ?? { open: 0, refunded: 0 }
}
