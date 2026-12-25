// Sự cố đang mở + lần máy chủ tự kiểm cuối, nằm trong mục "Trạng thái tính năng" của /admin.
// Dữ liệu: trường `alerts` của GET /api/admin-feature-status (null = máy chủ không đọc được).
import { AlertTriangle, CheckCircle2 } from 'lucide-react'

export interface OpsAlertStatus {
  lastCheckedAt: string | null
  /** Máy chủ tính: bộ tự kiểm đã dừng quá lâu. */
  checkStale: boolean
  mailConfigured: boolean
  recipientCount: number
  open: {
    kind: string
    title: string
    problem: string
    action: string
    openedAt: string | null
    /** Giờ của lượt lỗi cuối. */
    lastBadAt: string | null
    settling?: boolean
  }[]
}

const BOX = 'p-3 rounded-lg text-xs border'
const WARN = `${BOX} bg-amber-500/10 border-amber-500/30 text-amber-300 theme-light:text-amber-900`
const BAD = `${BOX} bg-rose-500/10 border-rose-500/30 text-rose-300 theme-light:text-rose-900`

function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString('vi-VN') : 'không rõ'
}

export default function OpsAlertSummary({ status }: { status: OpsAlertStatus | null }) {
  if (!status) return <p className={WARN}>Không đọc được trạng thái cảnh báo sự cố.</p>

  const canMail = status.mailConfigured && status.recipientCount > 0

  return (
    <section aria-label="Cảnh báo sự cố" className="space-y-2">
      {status.open.map((incident) => (
        <div key={incident.kind} className={BAD}>
          <p className="font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Sự cố đang mở: {incident.title}
          </p>
          <p className="mt-1">{incident.problem}</p>
          <p className="mt-1">Việc cần làm: {incident.action}</p>
          <p className="mt-1">
            Phát hiện lúc {when(incident.openedAt)}. Lỗi lần cuối lúc {when(incident.lastBadAt)}.
          </p>
          {incident.settling && (
            <p className="mt-1">Lần kiểm gần nhất đã tốt. Đang chờ yên đủ lâu mới đóng.</p>
          )}
        </div>
      ))}
      {status.checkStale ? (
        <p className={WARN}>
          Bộ tự kiểm không chạy.{' '}
          {status.lastCheckedAt
            ? `Lần kiểm cuối: ${when(status.lastCheckedAt)}.`
            : 'Chưa có lần kiểm nào.'}{' '}
          Danh sách sự cố ở đây có thể đã cũ.
        </p>
      ) : (
        <p className="text-xs text-zinc-400 flex items-center gap-2">
          {status.open.length === 0 && (
            <CheckCircle2
              className="w-4 h-4 shrink-0 text-emerald-400 theme-light:text-emerald-900"
              aria-hidden="true"
            />
          )}
          {status.open.length === 0 ? 'Không có sự cố đang mở. ' : ''}
          Lần kiểm cuối: {when(status.lastCheckedAt)}
        </p>
      )}
      {!canMail && (
        <p className={WARN}>
          Chưa gửi được thư cảnh báo:{' '}
          {status.mailConfigured
            ? 'chưa có người nhận (OPS_ALERT_EMAIL).'
            : 'máy chủ chưa cấu hình SMTP.'}
        </p>
      )}
    </section>
  )
}
