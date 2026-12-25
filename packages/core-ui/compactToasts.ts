// Tách khỏi ToastProvider để thẻ số hỗ trợ (tải theo trang) không kéo theo icon của khu thông báo.
import { createContext, useContext, useLayoutEffect } from 'react'

/** Xin chế độ gọn; trả hàm thôi giữ. Ngoài ToastProvider thì không có gì để thu gọn. */
export const CompactToastContext = createContext<(() => () => void) | null>(null)

/**
 * Gọi ở phần tử không bao giờ được để thông báo nổi che (thẻ số hỗ trợ). Còn phần tử đó trên trang thì
 * thông báo nằm gọn trong dải header (cao 3.5rem, trang không đặt nội dung ở đó), nên không phải đo đạc
 * hay ẩn thông báo: số gọi luôn bấm được mà lỗi vẫn luôn thấy được.
 */
export function useCompactToasts(): void {
  const hold = useContext(CompactToastContext)
  useLayoutEffect(() => hold?.(), [hold])
}
