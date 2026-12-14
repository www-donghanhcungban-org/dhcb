import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
for (const width of [390, 1440]) {
  test('Khách tìm ưu đãi ở ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/api/offers', (route) =>
      route.fulfill({
        json: ['cf', 'pack'].map((id) => ({
          id,
          benefit: 'Free credits',
          condition: 'Verified account',
          expiresAt: null,
          checkedAt: new Date().toISOString(),
        })),
      }),
    )
    await page.goto('/')
    await page.locator('a[href="/uu-dai"]').first().click()
    await expect(page.getByRole('article')).toHaveCount(2)
    await expect(page.locator('#offer-warning')).toContainText('Khóa thẻ')
    await page.getByLabel('Đối tượng', { exact: true }).selectOption('education')
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page.getByRole('link', { name: 'Xem tại GitHub' })).toHaveAttribute(
      'href',
      'https://education.github.com/pack',
    )
    await page.getByRole('searchbox').fill('abcxyz')
    await expect(page.getByRole('article')).toHaveCount(0)
    await page.getByRole('button', { name: 'Xóa bộ lọc' }).press('Enter')
    await expect(page.getByRole('article')).toHaveCount(2)
    await page.reload()
    await expect(page.getByRole('article')).toHaveCount(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    )
    const report = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag2aaa'])
      .analyze()
    expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  })
}
