import { expect, type Page } from '@playwright/test'
import { MOCK_APP_SETTINGS, mockLogin, type ThemeName } from './auth'

/**
 * Ba dải nhắc trên trang. Vòng quét a11y theo route đăng nhập bằng gói miễn phí, không có khuyến mãi nên
 * không dải nào hiện ra; vì vậy chữ của chúng từng gần trùng nền ở theme sáng mà cổng vẫn xanh.
 */
export const BANNERS = {
  'nhắc khách': 'Bạn đang xem ở chế độ khách',
  'sắp hết hạn gói': 'gia hạn ngay',
  'sắp hết khuyến mãi': 'app sẽ áp hạn mức lượt dùng/ngày',
} as const
export type BannerName = keyof typeof BANNERS

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()

/** Đăng nhập giả rồi biến phiên thành khách vãng lai (không dấu phiên, máy chủ không nhận cookie). */
export async function mockGuest(page: Page, theme?: ThemeName): Promise<void> {
  await mockLogin(page, 'vi', theme)
  await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
  await page.route('**/api/auth', (route) => route.fulfill({ json: { authenticated: false } }))
}

/** Mở một trang có đúng dải này và chờ dải hiện. */
export async function openBanner(page: Page, name: BannerName, theme: ThemeName) {
  if (name === 'nhắc khách') {
    await mockGuest(page, theme)
    await page.addInitScript(() => localStorage.setItem('dhcb_lsession_v1_e2e', '{}'))
  } else {
    await mockLogin(page, 'vi', theme)
  }
  // Máy chạy test có thể không có mạng ngoài: dải "ngoại tuyến" khi đó đè lên dải khuyến mãi.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }),
  )
  if (name === 'sắp hết hạn gói')
    await page.route('**/api/auth?action=me', async (route) => {
      await route.fulfill({
        json: {
          id: 'e2e-user-0001',
          email: 'e2e@example.com',
          name: 'E2E User',
          plan: 'vip',
          planExpiresAt: inDays(2),
          onboarded: true,
        },
      })
    })
  if (name === 'sắp hết khuyến mãi')
    await page.route('**/api/app-settings**', (route) =>
      route.fulfill({ json: { ...MOCK_APP_SETTINGS, promoUntil: inDays(5) } }),
    )
  await page.goto('/luyen-viet', { waitUntil: 'domcontentloaded' })
  const banner = page.getByRole('status').filter({ hasText: BANNERS[name] })
  await expect(banner).toBeVisible()
  return banner
}
