import { test, expect } from '@playwright/test'
import { mockLogin } from './helpers/auth'

test('Khung nhân vật và bộ chọn không tràn khi tăng chữ lên 200% ở 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 920 })
  const session = await page.context().newCDPSession(page)
  await session.send('Page.setFontSizes', { fontSizes: { standard: 32 } })
  await mockLogin(page)
  await page.route('**/api/companion**', (route) => route.fulfill({ json: { messages: [] } }))
  await page.goto('/ban-dong-hanh')
  await page
    .getByRole('group', { name: 'Hình đại diện' })
    .getByRole('button', { name: 'Nhân vật 3D' })
    .press('Enter')
  const choices = page.getByRole('group', { name: 'Chọn chân dung' })
  await choices.getByRole('button', { name: 'Linh' }).press('Enter')
  await expect(page.getByText('Đang tải Linh…')).toHaveCount(0, { timeout: 15000 })
  await expect(choices.getByRole('button', { pressed: true })).toHaveAccessibleName('Linh')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  const portrait = page.locator('canvas').first()
  await expect(portrait).toBeVisible()
  expect(await portrait.evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(375)
  expect(
    await choices
      .getByRole('button')
      .evaluateAll((buttons) => buttons.every((b) => b.scrollWidth <= b.clientWidth)),
  ).toBe(true)
})

for (const width of [390, 1440]) {
  test('Bộ chọn hình đại diện ở ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await mockLogin(page)
    await page.route('**/api/companion**', (route) => route.fulfill({ json: { messages: [] } }))
    const models: string[] = []
    await page.route('**/*.glb', (route) => {
      models.push(route.request().url())
      if (route.request().url().includes('companion.glb')) return route.continue()
      return route.fulfill({ status: 503 })
    })
    await page.goto('/ban-dong-hanh')
    const modes = page.getByRole('group', { name: 'Hình đại diện' })
    const avatar = modes.getByRole('button', { name: 'Nhân vật 3D' })
    await expect(avatar).toHaveAttribute('aria-pressed', String(width >= 1024))
    await avatar.press('Enter')
    await expect(avatar).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('canvas').first()).toBeVisible()
    const portraits = page.getByRole('group', { name: 'Chọn chân dung' })
    await expect(portraits.getByRole('button', { pressed: true })).toHaveAccessibleName('Robot')
    expect(models).toHaveLength(0)
    const webgl = await page.evaluate(() =>
      Boolean(document.createElement('canvas').getContext('webgl')),
    )
    for (const name of ['An', 'Minh', 'Linh', 'Khoa']) {
      await portraits.getByRole('button', { name, exact: true }).press('Enter')
      await expect(portraits.getByRole('button', { pressed: true })).toHaveAccessibleName(name)
      if (name === 'An' && webgl) {
        await expect(page.getByText('Đang tải An…')).toHaveCount(0, { timeout: 15000 })
        await expect(page.getByRole('img', { name: 'Bạn đồng hành An' })).toBeVisible()
        expect(models).toHaveLength(1)
      } else {
        await expect(page.getByText('Chưa tải được ' + name + '. Đang dùng Robot.')).toBeVisible()
      }
    }
    await portraits.getByRole('button', { name: 'Robot' }).click()
    await expect(page.getByText('Chưa tải được', { exact: false })).toHaveCount(0)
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
