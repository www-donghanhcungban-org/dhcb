import { test, expect } from '@playwright/test'
import { mockLogin } from './helpers/auth'
for (const width of [390, 1440]) {
  test('Bộ chọn hình đại diện ở ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await mockLogin(page)
    await page.route('**/api/companion**', (route) => route.fulfill({ json: { messages: [] } }))
    await page.goto('/ban-dong-hanh')
    const modes = page.getByRole('group', { name: 'Hình đại diện' })
    const avatar = modes.getByRole('button', { name: 'Nhân vật 3D' })
    await expect(avatar).toHaveAttribute('aria-pressed', String(width >= 1024))
    await avatar.press('Enter')
    await expect(avatar).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('canvas').first()).toBeVisible()
    const boxes = await modes
      .getByRole('button')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top))
    expect(boxes).toHaveLength(3)
    expect(new Set(boxes).size).toBe(1)
    await modes.getByRole('button', { name: 'Quả cầu âm thanh' }).click()
    await expect(avatar).toHaveAttribute('aria-pressed', 'false')
    await modes.getByRole('button', { name: 'Gọn nhẹ' }).click()
    await expect(modes.getByRole('button', { pressed: true })).toHaveAccessibleName('Gọn nhẹ')
  })
}
