import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { getStoredToken } from '@core/authHeader'
import { sessionEpoch } from '@core/sessionEpoch'
import { useAuth } from '../context/useAuth'
import { getSafetyNotice, publishSafetyNotice } from './safetyNotice'

/**
 * Cho màn tự hiện thẻ số hỗ trợ trong trang. Khách đăng nhập hoặc đăng ký ở thẻ trình duyệt khác thì vẫn là người
 * đang ngồi đó, nhưng chỗ đặt thẻ có thể biến mất: tài khoản mới bị đưa sang /onboarding, phòng nói đóng theo
 * phiên. Khi đó thẻ chuyển sang hộp chung. Không chuyển khi khách tự rời đi, khi tài khoản đăng xuất hoặc bị
 * thay, khi trong trang đã có thẻ mới, và khi hộp chung đang giữ một thẻ nặng bằng hoặc hơn (thẻ đó mới hơn).
 *
 * @param notice thẻ ĐANG hiện trong trang, không có thì null.
 */
export function useGuestSafetyHandover(notice: CompanionSafetyNotice | null): void {
  const { user } = useAuth()
  const isGuest = user?.isGuest === true
  const wasGuest = useRef(isGuest)
  // Dấu phiên lúc ứng dụng nhận ra người đang ngồi đây, KHÔNG phải lúc thẻ hiện: khách có thể đã đăng ký
  // trong lúc chờ lời đáp, khi đó dấu lúc thẻ hiện đã là dấu mới.
  const guestMarker = useRef<string | null>(null)
  // Lần vẽ mới nhất. Effect layout chạy trước mọi lần dọn effect thường nên lúc dọn ở dưới đã có giá trị này.
  const latest = useRef({ notice, isGuest })
  useLayoutEffect(() => {
    latest.current = { notice, isGuest }
    return () => {
      latest.current = { ...latest.current, notice: null }
    }
  }, [notice, isGuest])
  useEffect(() => {
    if (!notice) return
    const epoch = sessionEpoch()
    return () => {
      const token = getStoredToken()
      // Máy chủ lỗi lúc mở trang thì khách cũng có dấu phiên: phải là dấu mới, hoặc đã biết là ai.
      const signedIn = token !== null && (token !== guestMarker.current || !latest.current.isGuest)
      if (!wasGuest.current || !signedIn || sessionEpoch() !== epoch || latest.current.notice)
        return
      const inBox = getSafetyNotice()
      if (!inBox || (inBox.level === 'concern' && notice.level === 'imminent'))
        publishSafetyNotice(notice)
    }
  }, [notice])
  // Ghi trong effect chứ không lúc vẽ: khi dọn effect ở trên, đây còn là giá trị của lần vẽ TRƯỚC, lúc thẻ còn hiện.
  useEffect(() => {
    wasGuest.current = isGuest
  }, [isGuest])
  useEffect(() => {
    guestMarker.current = getStoredToken()
  }, [user])
}
