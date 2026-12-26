import { expect, type Page } from '@playwright/test'
import { mockLogin, type ThemeName } from './auth'

/** Đăng nhập giả rồi biến phiên thành khách vãng lai (không dấu phiên, máy chủ không nhận cookie). */
export async function mockGuest(page: Page, theme?: ThemeName): Promise<void> {
  await mockLogin(page, 'vi', theme)
  await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
  await page.route('**/api/auth', (route) => route.fulfill({ json: { authenticated: false } }))
}

/**
 * Mở một trang có dải nhắc khách và chờ dải hiện. Vòng quét a11y theo route không làm nó hiện ra, nên chữ của
 * dải từng gần trùng nền ở theme sáng mà cổng vẫn xanh.
 */
export async function openGuestBanner(page: Page, theme: ThemeName) {
  await mockGuest(page, theme)
  await page.addInitScript(() => localStorage.setItem('dhcb_lsession_v1_e2e', '{}'))
  // Máy chạy test có thể không có mạng ngoài: dải "ngoại tuyến" khi đó đè lên.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }),
  )
  await page.goto('/luyen-viet', { waitUntil: 'domcontentloaded' })
  const banner = page.getByRole('status').filter({ hasText: 'Bạn đang xem ở chế độ khách' })
  await expect(banner).toBeVisible()
  return banner
}
