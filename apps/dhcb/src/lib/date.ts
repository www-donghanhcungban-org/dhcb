// date.ts — Ngày theo giờ Việt Nam + tiện ích chuỗi ngày. Nguồn duy nhất ở
// packages/core-contracts/vnDate.ts (dùng chung với server — đợt E4 audit 2026-10-10); file này
// giữ đường import cũ cho phía client.
import { vnDateStr } from '@dhcb/core-contracts/vnDate'

export {
  vnDateStr,
  vnDayOfWeek,
  MS_DAY,
  dateStrToMs,
  daysBetween,
  addDays,
  weekStartOf,
} from '@dhcb/core-contracts/vnDate'

// Định dạng ngày dd/mm/yyyy THEO GIỜ VIỆT NAM (nhất quán với vnDateStr() dùng
// chung toàn app) — tránh lệch ngày nếu trình duyệt người xem ở múi giờ khác.
//
// Ngày không hợp lệ → "—" (dữ liệu ngoài, vd hạn việc). `Intl` ném RangeError với
// ngày hỏng, mà hàm này gọi thẳng trong lúc render → một giá trị xấu làm sập cả trang (AUD-CODE-003).
export function formatDateVN(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const [y, m, d] = vnDateStr(date).split('-')
  return `${d}/${m}/${y}`
}
