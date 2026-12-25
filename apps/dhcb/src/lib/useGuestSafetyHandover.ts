import { useEffect, useRef } from 'react'
import type { CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { getStoredToken } from '@core/authHeader'
import { sessionEpoch } from '@core/sessionEpoch'
import { useAuth } from '../context/useAuth'
import { publishSafetyNotice } from './safetyNotice'

/**
 * Cho màn tự hiện thẻ số hỗ trợ trong trang. Khách đăng nhập hoặc đăng ký ở thẻ trình duyệt khác thì vẫn là người
 * đang ngồi đó, nhưng chỗ đặt thẻ có thể biến mất: tài khoản mới bị đưa sang /onboarding, phòng nói đóng theo
 * phiên. Khi đó thẻ chuyển sang hộp chung. Khách tự rời đi, tài khoản đăng xuất hoặc bị thay thì không chuyển.
 *
 * @param notice thẻ ĐANG hiện trong trang, không có thì null.
 */
export function useGuestSafetyHandover(notice: CompanionSafetyNotice | null): void {
  const isGuest = useAuth().user?.isGuest === true
  const wasGuest = useRef(isGuest)
  useEffect(() => {
    if (!notice) return
    const epoch = sessionEpoch()
    return () => {
      const signedIn = getStoredToken() !== null && sessionEpoch() === epoch
      if (wasGuest.current && signedIn) publishSafetyNotice(notice)
    }
  }, [notice])
  // Đứng SAU: lúc dọn effect ở trên, giá trị này vẫn là của lần vẽ mà thẻ còn hiện.
  useEffect(() => {
    wasGuest.current = isGuest
  }, [isGuest])
}
