import { hasOpenModal } from '@core/useQuizKeyboard'
import { REDUCED_MOTION_QUERY } from './motionAwareLoop'

/**
 * Cuộn tới ĐẦU thẻ số hỗ trợ khi lượt vừa rồi có thẻ. Cuộn xuống cuối như lượt thường thì trên
 * điện thoại nhỏ số đầu tiên (111) trôi khỏi màn hình. Giảm chuyển động → nhảy thẳng, không trượt.
 */
export function revealSupportCard(card: Element | null): void {
  const reduced = window.matchMedia?.(REDUCED_MOTION_QUERY).matches
  card?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
}

/**
 * Cuộn khung hội thoại tới chỗ mới nhất: đầu thẻ nếu lượt mới nhất có thẻ, không thì xuống cuối.
 * Mọi chỗ tự cuộn của Chat và Luyện nói phải đi qua đây: sót một chỗ là cú cuộn muộn kéo mất thẻ.
 *
 * `failed`: lượt vừa hỏng, báo lỗi nằm cuối khung. Nếu thẻ đang ở hộp thoại che trang thì trang phía dưới
 * dừng ở báo lỗi: đóng hộp là thấy ngay.
 */
export function scrollToLatest(
  supportCard: Element | null,
  end: Element | null,
  failed = false,
): void {
  if (supportCard && !(failed && hasOpenModal())) revealSupportCard(supportCard)
  else end?.scrollIntoView({ behavior: 'smooth' })
}
