// E2E — khối cảnh báo sự cố trong mục "Trạng thái tính năng" của trang quản trị (changelog 0782).
// Không có backend thật (Vite dev) nên giả /api/admin-feature-status; khoá và trạng thái thật có test
// tích hợp Postgres ở apps/server/src/api/_lib/opsAlerts.integration.test.ts.
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mockLogin } from './helpers/auth'
import { freezeAnimations } from './helpers/axe'

for (const theme of ['blue-sky', 'dark-blue'] as const) {
  test(`admin: thấy sự cố đang mở, việc cần làm và lần kiểm cuối (${theme})`, async ({
    page,
  }, testInfo) => {
    await mockLogin(page, 'vi', theme, { isAdmin: true })
    const alerts = {
      lastCheckedAt: new Date().toISOString(),
      checkStale: false,
      mailConfigured: true,
      recipientCount: 0,
      open: [
        {
          kind: 'primary_ai',
          title: 'AI chính (Claude)',
          problem:
            'AI chính từ chối khoá ở lượt lỗi gần nhất. Nơi bị lỗi: trò chuyện, luyện nói và tranh biện; Bạn Đồng Hành, chấm bài và góp ý mã.',
          action: 'Tạo khoá mới ở trang quản lý Anthropic rồi nạp lại ứng dụng.',
          openedAt: new Date().toISOString(),
          lastBadAt: new Date().toISOString(),
        },
      ],
    }
    await page.route('**/api/admin-feature-status', (route) =>
      route.fulfill({ json: { latest: null, history: [], alerts } }),
    )
    await page.goto('/admin-s?tab=usage', { waitUntil: 'domcontentloaded' })
    const region = page.getByRole('region', { name: 'Cảnh báo sự cố' })
    await expect(region.getByText('Sự cố đang mở: AI chính (Claude)')).toBeVisible({
      timeout: 30_000,
    })
    await expect(region.getByText(/Việc cần làm: Tạo khoá mới/)).toBeVisible()
    await expect(region.getByText(/Lỗi lần cuối lúc/)).toBeVisible()
    await expect(region.getByText(/Lần kiểm cuối/)).toBeVisible()
    await expect(region.getByText(/chưa có người nhận/)).toBeVisible()
    await freezeAnimations(page)
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="Cảnh báo sự cố"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
      const overflow = await region.evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      await region.scrollIntoViewIfNeeded()
      await page.screenshot({ path: testInfo.outputPath(`canh-bao-${theme}-${width}.png`) })
    }
  })
}
