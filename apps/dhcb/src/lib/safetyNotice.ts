// lib/safetyNotice.ts — thẻ số hỗ trợ mà /api/agent gửi kèm khi server thấy dấu hiệu khủng hoảng.
//
// Màn trò chuyện tự hiện thẻ ngay dưới lời đáp (truyền `onSafety` cho callClaude). Màn nào không
// có chỗ (chấm bài, đóng vai, phỏng vấn…) thì thẻ vào kho này và `SafetyNoticeHost` ở App hiện
// lên: thẻ không bao giờ bị bỏ chỉ vì một màn mới quên xử lý.
import type { CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { onSessionChange, sessionEpoch } from '@core/sessionEpoch'

let current: CompanionSafetyNotice | null = null
const listeners = new Set<() => void>()

function set(next: CompanionSafetyNotice | null) {
  // Thẻ nguy cấp chưa đóng thì thẻ nhẹ hơn không thay được, dù về theo thứ tự nào.
  if (next?.level === 'concern' && current?.level === 'imminent') return
  current = next
  for (const notify of listeners) notify()
}

export const publishSafetyNotice = (notice: CompanionSafetyNotice) => set(notice)
/**
 * Gọi LÚC GỬI, rồi đưa phản hồi (kể cả phản hồi lỗi) cho hàm nhận được: có thẻ thì hiện ở hộp chung.
 * Cho màn không tự đặt thẻ trong trang. Trong lúc chờ mà người gửi đã đăng xuất hoặc đổi tài khoản
 * thì bỏ thẻ. `show` cho màn muốn tự quyết cách hiện.
 */
export function safetyReader(show = publishSafetyNotice): (body: unknown) => void {
  const session = sessionEpoch()
  return (body) => {
    const notice = readSafetyNotice(body)
    if (notice && sessionEpoch() === session) show(notice)
  }
}
export const dismissSafetyNotice = () => set(null)
export const getSafetyNotice = () => current

// Thẻ của ai thì chỉ người đó thấy: phiên đổi là gỡ.
onSessionChange(dismissSafetyNotice)

export function subscribeSafetyNotice(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

/** Đọc `safety` trong body của /api/agent; sai khuôn → null. Không dùng zod: file này ở gói khởi động. */
export function readSafetyNotice(body: unknown): CompanionSafetyNotice | null {
  const safety = (body as { safety?: Partial<CompanionSafetyNotice> } | null)?.safety
  if (!safety || (safety.level !== 'concern' && safety.level !== 'imminent')) return null
  if (!Array.isArray(safety.resources) || safety.resources.length === 0) return null
  if (!safety.resources.every((r) => typeof r?.phone === 'string' && typeof r.name === 'string'))
    return null
  return safety as CompanionSafetyNotice
}
