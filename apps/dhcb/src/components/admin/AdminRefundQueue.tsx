// AdminRefundQueue — "Cần hoàn tiền": tiền SePay về cho đơn người dùng ĐÃ HUỶ, của tài khoản ĐÃ XOÁ
// (changelog 0546) hoặc đơn ĐÃ TRẢ bằng giao dịch khác (0773). Khoản về đơn admin khớp tay, khoản
// chuyển thiếu và khoản chuyển muộn (0777) nằm riêng ở "Cần đối chiếu": chưa khẳng định phải hoàn.
// Webhook không cấp gói cho các khoản này; admin hoàn tiền ngoài hệ thống (tra sao kê theo mã tham
// chiếu) rồi bấm "Đã hoàn tiền" + ghi chú. Khoản cần đối chiếu có thêm cách đóng "Không phải hoàn". Dòng
// CSDL chỉ chuyển được một chiều (needed → refunded hoặc not_needed) nên đó chính là bản ghi kiểm toán.
//
// Hiện NỔI BẬT ở đầu mục thanh toán khi còn khoản chưa xử lý; ẩn hẳn khi chưa từng có khoản nào.

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { getAuthHeader } from '@core/authHeader'
import { buttonClass } from '@core/buttonStyles'
import {
  AdminRefundListSchema,
  isRefundReviewReason,
  REFUND_NOTE_MAX,
  type AdminRefundRow,
} from '@dhcb/core-contracts/paymentCancel'
import { thongDiepLoiQuanTri } from '../../lib/friendlyError'

const REASON_LABEL: Record<AdminRefundRow['reason'], string> = {
  cancelled_by_user: 'Người dùng đã tự huỷ đơn',
  account_deleted: 'Tài khoản đã xoá',
  duplicate_payment: 'Khách chuyển trùng: đơn đã trả bằng giao dịch khác',
  manual_match_review: 'Đơn đã khớp tay: chưa rõ khoản này là khoản đầu hay chuyển trùng',
  underpaid_review: 'Khách chuyển thiếu so với số tiền đơn',
  late_review: 'Tiền về sau hạn trả của đơn quá 24 giờ',
}

const ORDER_STATUS_LABEL: Record<AdminRefundRow['orderStatus'], string> = {
  pending: 'Chờ trả',
  paid: 'Đã trả',
  failed: 'Thất bại',
  expired: 'Quá hạn',
  cancelled: 'Người dùng huỷ',
}

const vnd = (amount: number) => `${amount.toLocaleString('vi-VN')} đ`

/** "99.000 đ (khoản về thiếu 89.000 đ)" — admin không phải tự trừ. */
function orderAmountText({ amountVnd, orderAmountVnd }: AdminRefundRow): string {
  const diff = amountVnd - orderAmountVnd
  const compared = diff === 0 ? 'đủ' : diff < 0 ? `thiếu ${vnd(-diff)}` : `thừa ${vnd(diff)}`
  return `${vnd(orderAmountVnd)} (khoản về ${compared})`
}

const ORDER_PAID_WARNING = 'Đơn này đã có một khoản được xác nhận.'

type CloseAction = 'mark-refunded' | 'mark-not-needed'

/** Hai cách đóng một khoản cần đối chiếu. Cả hai đều một chiều nên đều phải xác nhận. */
const REVIEW_ACTIONS: Array<{
  action: CloseAction
  label: string
  confirmLabel: string
  consequence: string
  /**
   * Câu in đậm theo trạng thái đơn. Đơn đã trả thì tiêu chí là "khoản này đã được TÍNH cho đơn chưa", không
   * phải "có một khoản khác không": khách chuyển thiếu rồi bù thì nhiều khoản cùng được tính cho một đơn.
   */
  notice: Partial<Record<AdminRefundRow['orderStatus'], string>>
}> = [
  {
    action: 'mark-not-needed',
    label: 'Không phải hoàn',
    confirmLabel: 'Xác nhận không phải hoàn',
    consequence: 'Khoản này sẽ được ghi là đã đối chiếu, không phải hoàn.',
    notice: {
      paid: `${ORDER_PAID_WARNING} Chỉ tiếp tục khi khoản này đã được tính cho đơn.`,
      pending: 'Khách chưa được cấp gói cho đơn này.',
      failed: 'Khách chưa được cấp gói cho đơn này.',
      cancelled: 'Đơn này đã huỷ, không cấp gói được nữa: khoản này phải hoàn cho khách.',
      // Đơn chỉ sang `expired` khi chủ đơn xoá tài khoản (accountErasureService).
      expired:
        'Tài khoản của đơn này đã xoá, không cấp gói được nữa: khoản này phải hoàn cho khách.',
    },
  },
  {
    action: 'mark-refunded',
    label: 'Đã hoàn tiền',
    confirmLabel: 'Xác nhận đã hoàn tiền',
    consequence: 'Khoản này sẽ được ghi là đã chuyển trả cho khách.',
    notice: { paid: `${ORDER_PAID_WARNING} Chỉ tiếp tục khi khoản này chưa được tính cho đơn.` },
  },
]

const smButton = (variant: 'primary' | 'outline') =>
  buttonClass({ variant, size: 'sm', className: 'tap-44' })

function RefundItem({ row, onMarked }: { row: AdminRefundRow; onMarked: () => void }) {
  const uid = useId()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState<CloseAction | null>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  // Nút vừa mở bước xác nhận — "Quay lại" thì trả tiêu điểm về đúng nút đó.
  const returnTo = useRef<CloseAction | null>(null)
  const actionRefs = useRef<Partial<Record<CloseAction, HTMLButtonElement | null>>>({})
  const isReview = isRefundReviewReason(row.reason)
  const warnOrderPaid = isReview && row.status === 'needed' && row.orderStatus === 'paid'

  useEffect(() => {
    if (confirming) {
      confirmRef.current?.focus()
    } else if (returnTo.current) {
      actionRefs.current[returnTo.current]?.focus()
      returnTo.current = null
    }
  }, [confirming])

  async function close(action: CloseAction) {
    if (busy || !note.trim()) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/admin-payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ action, refundId: row.id, note: note.trim() }),
      })
      const data: unknown = await res.json().catch(() => null)
      if (!res.ok) {
        const msg =
          data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
            ? data.error
            : 'Không ghi nhận được'
        throw new Error(msg)
      }
      onMarked()
    } catch (err: unknown) {
      setError(thongDiepLoiQuanTri(err, 'Không ghi nhận được'))
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    // Khoản cần đối chiếu có HAI cách đóng ⇒ Enter trong ô ghi chú không được tự chọn thay admin.
    if (!isReview) void close('mark-refunded')
  }

  const pending = REVIEW_ACTIONS.find((a) => a.action === confirming)

  // [nhãn, giá trị, là mã (chữ đơn cách để đọc/đối chiếu từng ký tự)]
  const fields: Array<[string, string, boolean]> = [
    ['Số tiền về', vnd(row.amountVnd), false],
    ...(isReview
      ? ([
          ['Số tiền đơn', orderAmountText(row), false],
          ['Trạng thái đơn', ORDER_STATUS_LABEL[row.orderStatus], false],
        ] satisfies Array<[string, string, boolean]>)
      : []),
    ['Mã giao dịch SePay', row.providerTxnId, true],
    ['Mã tham chiếu ngân hàng', row.referenceCode ?? '—', true],
    ['Ngân hàng', row.gateway ?? '—', false],
    ['Tài khoản nhận', row.receivingAccount ?? '—', true],
    [
      'Thời gian giao dịch',
      row.transactionDate ?? new Date(row.receivedAt).toLocaleString('vi-VN'),
      false,
    ],
    ['Mã đơn', row.paymentCode, true],
    ['Lý do không cấp gói', REASON_LABEL[row.reason], false],
  ]

  return (
    <li className="space-y-2 rounded-xl border border-line-strong bg-surface-raised p-3">
      <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-xs text-content sm:grid-cols-[auto_1fr]">
        {fields.map(([k, v, isCode]) => (
          <div key={k} className="contents">
            <dt className="text-content-secondary">{k}</dt>
            <dd className={`mb-1 sm:mb-0 ${isCode ? 'break-all font-mono' : 'break-words'}`}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      {warnOrderPaid && (
        <p
          id={`${uid}-paid`}
          className="rounded-lg border-2 border-warm-500 p-2 text-xs font-semibold text-content"
        >
          {ORDER_PAID_WARNING} Nếu khoản này đã được tính cho đơn (kể cả khi cộng nhiều khoản để
          khớp tay) thì không phải hoàn. Chưa được tính thì phải hoàn.
        </p>
      )}
      {row.status !== 'needed' ? (
        <p className="text-xs text-content">
          {row.status === 'refunded' ? 'Đã hoàn' : 'Đã đối chiếu, không phải hoàn'} lúc{' '}
          {row.refundedAt ? new Date(row.refundedAt).toLocaleString('vi-VN') : '—'} · Ghi chú:{' '}
          {row.refundNote}
        </p>
      ) : (
        <form className="space-y-2" onSubmit={onSubmit}>
          <label htmlFor={`${uid}-note`} className="block text-xs text-content">
            {isReview
              ? 'Ghi chú đối chiếu (vd ngày và mã trên sao kê, hoặc mã giao dịch chuyển trả) — bắt buộc'
              : 'Ghi chú hoàn tiền (vd mã giao dịch chuyển trả) — bắt buộc'}
          </label>
          <input
            id={`${uid}-note`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={REFUND_NOTE_MAX}
            disabled={busy || confirming !== null}
            aria-describedby={warnOrderPaid ? `${uid}-paid` : undefined}
            className="w-full rounded-lg border border-line-strong bg-surface-card px-3 py-2 text-sm text-content"
          />
          {error && (
            <p role="alert" className="text-xs text-content">
              {error}
            </p>
          )}
          {!isReview && (
            <button type="submit" disabled={busy || !note.trim()} className={smButton('primary')}>
              {busy ? 'Đang ghi nhận…' : 'Đã hoàn tiền'}
            </button>
          )}
          {isReview && !pending && (
            <div className="flex flex-wrap gap-2">
              {REVIEW_ACTIONS.map(({ action, label }) => (
                <button
                  key={action}
                  ref={(el) => {
                    actionRefs.current[action] = el
                  }}
                  type="button"
                  disabled={!note.trim()}
                  onClick={() => {
                    setError('')
                    setConfirming(action)
                  }}
                  className={smButton('outline')}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {isReview && pending && (
            <div
              role="group"
              aria-labelledby={`${uid}-confirm`}
              className="space-y-2 rounded-lg border border-line-strong p-3"
            >
              <p id={`${uid}-confirm`} className="text-xs text-content">
                {pending.notice[row.orderStatus] && (
                  <strong>{pending.notice[row.orderStatus]} </strong>
                )}
                {pending.consequence} Ghi xong thì không sửa và không mở lại được.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  ref={confirmRef}
                  type="button"
                  // Không `disabled` khi đang gửi: nút mất tiêu điểm thì người dùng bàn phím rơi về đầu
                  // trang. `close()` tự chặn bấm lặp.
                  aria-disabled={busy}
                  onClick={() => void close(pending.action)}
                  className={smButton('primary')}
                >
                  {busy ? 'Đang ghi nhận…' : pending.confirmLabel}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    returnTo.current = pending.action
                    setConfirming(null)
                  }}
                  className={smButton('outline')}
                >
                  Quay lại
                </button>
              </div>
            </div>
          )}
        </form>
      )}
    </li>
  )
}

/** `refreshKey` đổi ⇒ tải lại (vừa khớp tay một đơn: trạng thái đơn trong danh sách đã cũ). */
export default function AdminRefundQueue({ refreshKey = 0 }: { refreshKey?: number }) {
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [rows, setRows] = useState<AdminRefundRow[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-payments?view=refunds', {
        headers: getAuthHeader(),
      })
      if (!res.ok) throw new Error('Không tải được danh sách cần hoàn tiền')
      const parsed = AdminRefundListSchema.safeParse(await res.json().catch(() => null))
      if (!parsed.success) throw new Error('Dữ liệu cần hoàn tiền không hợp lệ')
      setError('')
      setRows(parsed.data.refunds)
    } catch (err: unknown) {
      setError(thongDiepLoiQuanTri(err, 'Không tải được danh sách cần hoàn tiền'))
    }
  }, [])

  useEffect(() => {
    // Hoãn sang microtask — không setState đồng bộ trong thân effect (react-hooks 7).
    void Promise.resolve().then(load)
  }, [load, refreshKey])

  /** Khoản vừa đóng rời khỏi danh sách đang mở ⇒ đưa tiêu điểm về tiêu đề, không để rơi về đầu trang. */
  const reloadAfterClose = () => {
    void load().then(() => titleRef.current?.focus())
  }

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-line-strong p-3 text-xs text-content">
        {error}{' '}
        <button
          type="button"
          onClick={() => void load()}
          className={buttonClass({ variant: 'outline', size: 'sm' })}
        >
          Thử lại
        </button>
      </div>
    )
  }
  // Chưa tải xong hoặc chưa từng có khoản nào ⇒ không chiếm chỗ.
  if (!rows || rows.length === 0) return null

  const open = rows.filter((r) => r.status === 'needed')
  const needed = open.filter((r) => !isRefundReviewReason(r.reason))
  const review = open.filter((r) => isRefundReviewReason(r.reason))
  const closedGroups = [
    { label: 'Đã hoàn', rows: rows.filter((r) => r.status === 'refunded') },
    {
      label: 'Đã đối chiếu, không phải hoàn',
      rows: rows.filter((r) => r.status === 'not_needed'),
    },
  ].filter((g) => g.rows.length > 0)
  return (
    <section
      aria-labelledby={titleId}
      className={`space-y-3 rounded-xl bg-surface-card p-3 ${
        open.length > 0 ? 'border-2 border-warm-500' : 'border border-line-subtle'
      }`}
    >
      <h4 id={titleId} ref={titleRef} tabIndex={-1} className="text-sm font-semibold text-content">
        Cần hoàn tiền ({needed.length})
      </h4>
      <p className="text-xs text-content">
        Tiền đã về cho đơn người dùng đã huỷ, tài khoản đã xoá hoặc đơn đã trả bằng giao dịch khác —
        hệ thống KHÔNG cấp gói. Tra sao kê theo mã tham chiếu để biết tài khoản nguồn, chuyển trả,
        rồi bấm “Đã hoàn tiền”.
      </p>
      {needed.length > 0 && (
        <ul className="space-y-2">
          {needed.map((r) => (
            <RefundItem key={r.id} row={r} onMarked={reloadAfterClose} />
          ))}
        </ul>
      )}
      {review.length > 0 && (
        <div data-refund-review className="space-y-2">
          <h5 className="text-sm font-semibold text-content">Cần đối chiếu ({review.length})</h5>
          <p className="text-xs text-content">
            Tiền về cho đơn đã khớp tay, tiền chuyển thiếu hoặc chuyển muộn. Hệ thống KHÔNG cấp gói
            và không cộng dồn các khoản thiếu. Đối chiếu sao kê trước. Nếu khoản này đã được dùng để
            khớp tay đơn thì ghi chú rồi bấm “Không phải hoàn”. Nếu phải trả lại thì chuyển trả cho
            khách trước, rồi mới bấm “Đã hoàn tiền”.
          </p>
          <ul className="space-y-2">
            {review.map((r) => (
              <RefundItem key={r.id} row={r} onMarked={reloadAfterClose} />
            ))}
          </ul>
        </div>
      )}
      {closedGroups.map((g) => (
        <details key={g.label}>
          <summary className="tap-44 cursor-pointer text-xs text-content">
            {g.label} ({g.rows.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {g.rows.map((r) => (
              <RefundItem key={r.id} row={r} onMarked={reloadAfterClose} />
            ))}
          </ul>
        </details>
      ))}
    </section>
  )
}
