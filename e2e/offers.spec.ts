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

const guide = {
  id: 'cf',
  summary: 'Tín dụng đám mây cho startup đủ điều kiện.',
  eligibility: ['Startup có website hoạt động'],
  steps: [
    { title: 'Mở trang chính thức', detail: 'Chọn nút đăng ký dành cho startup.' },
    { title: 'Điền hồ sơ', detail: 'Cung cấp thông tin công ty.' },
  ],
  documents: [],
  cautions: ['Đối chiếu lại điều kiện trước khi nộp.'],
  notStated: ['Trang chính thức chưa nêu rõ thời gian duyệt.'],
  generatedAt: '2026-12-14T02:00:00.000Z',
  basis: '0123456789abcdef',
}
for (const width of [390, 1440]) {
  test('Khách mở hướng dẫn đăng ký ở ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/api/offers?guide=cf', (route) => route.fulfill({ json: guide }))
    await page.route('**/api/offers', (route) =>
      route.fulfill({
        json: [
          {
            id: 'cf',
            benefit: 'Free credits',
            condition: 'Verified account',
            expiresAt: null,
            checkedAt: new Date().toISOString(),
          },
        ],
      }),
    )
    await page.goto('/uu-dai')
    await page.getByRole('link', { name: /Hướng dẫn đăng ký/ }).click()
    await expect(page).toHaveURL(/\/uu-dai\/cf$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Cloudflare')
    await expect(page.getByRole('listitem').filter({ hasText: 'Điền hồ sơ' })).toBeVisible()
    await expect(page.getByText('Claude Sonnet')).toBeVisible()
    await expect(page.getByRole('link', { name: /Mở trang chính thức/ })).toHaveAttribute(
      'href',
      'https://www.cloudflare.com/startups/',
    )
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
