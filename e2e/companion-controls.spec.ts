import { test, expect } from '@playwright/test'
import { mockLogin } from './helpers/auth'

for (const width of [390, 1440]) {
  test(
    'Trò chuyện giữ hình, cuộn riêng và dùng micro tại chỗ ở ' + width + 'px',
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await mockLogin(page)
      const messages = Array.from({ length: 50 }, (_, i) => ({
        id: String(i),
        role: i % 2 ? 'companion' : 'user',
        content: 'Nội dung hội thoại số ' + i,
        createdAt: '2026-12-01T10:00:00Z',
      }))
      await page.route('**/api/companion', (route) => route.fulfill({ json: { messages } }))
      await page.route('**/*.glb', (route) => route.fulfill({ status: 503 }))
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: async () => {
              throw new DOMException('Permission denied', 'NotAllowedError')
            },
          },
        })
      })
      await page.goto('/ban-dong-hanh')
      const log = page.getByRole('log', { name: 'Tin nhắn' })
      await expect(log.getByText('Nội dung hội thoại số 49', { exact: true })).toBeVisible()
      await expect
        .poll(() => log.evaluate((e) => e.scrollHeight > e.clientHeight && e.scrollTop > 0))
        .toBe(true)
      const before = await page.evaluate(() => window.scrollY)
      await log.evaluate((e) => {
        e.scrollTop = 0
      })
      const jump = page.getByRole('button', { name: 'Tin mới nhất' })
      await expect(jump).toBeVisible()
      expect(await page.evaluate(() => window.scrollY)).toBe(before)
      await jump.click()
      await expect(jump).toHaveCount(0)
      const mic = page.getByRole('button', { name: 'Nói với Bạn Đồng Hành', exact: true })
      await expect(mic).toHaveCount(width === 390 ? 1 : 2)
      await mic.first().click()
      await expect(page.getByText(/Không truy cập được micro/)).toBeVisible()
      await expect(log).toBeVisible()
      await page
        .getByRole('combobox', { name: /Gợi ý nhân vật/ })
        .selectOption(width === 390 ? 'female' : 'male')
      await expect(
        page.getByRole('combobox', { name: /Gợi ý nhân vật/ }).locator('option:not([disabled])'),
      ).toHaveText(['Tôi là nữ · Chọn Hổ Phách', 'Tôi là nam · Chọn Bạch Kim'])
      const portraits = page.getByRole('group', { name: 'Chọn chân dung' })
      const selected = portraits.getByRole('button', { pressed: true })
      await expect(selected).toHaveAccessibleName(width === 390 ? 'Hổ Phách' : 'Bạch Kim')
      await page.getByRole('button', { name: 'Xem tất cả (28)' }).click()
      await portraits.getByRole('button', { name: 'Lục Diệp' }).click()
      await page.reload()
      await expect(selected).toHaveAccessibleName('Lục Diệp')
      await page.getByRole('button', { name: 'Ghi nhớ', exact: true }).click()
      await expect(mic).toHaveCount(0)
      await expect(page.locator('a[href="/ban-dong-hanh"]:visible').first()).toBeVisible()
    },
  )
}
