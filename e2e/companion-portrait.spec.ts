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
  await choices.getByRole('button', { name: 'Lục Diệp' }).press('Enter')
  await expect(page.getByText('Đang tải Lục Diệp…')).toHaveCount(0, { timeout: 15000 })
  await expect(choices.getByRole('button', { pressed: true })).toHaveAccessibleName('Lục Diệp')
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
      if (route.request().url().includes('su.glb')) return route.continue()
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
      Boolean(document.createElement('canvas').getContext('webgl2')),
    )
    for (const name of ['Bạch Kim', 'Samurai', 'Lục Diệp', 'Ngân Hà Bạc']) {
      await portraits.getByRole('button', { name, exact: true }).press('Enter')
      await expect(portraits.getByRole('button', { pressed: true })).toHaveAccessibleName(name)
      if (name === 'Bạch Kim' && webgl) {
        await expect(page.getByText('Đang tải Bạch Kim…')).toHaveCount(0, { timeout: 15000 })
        await expect(page.getByRole('img', { name: 'Bạn đồng hành Bạch Kim' })).toBeVisible()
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

test('Chọn giáp Hổ Phách bằng bàn phím, chỉ tải một tệp và nhớ khi mở lại', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 880 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockLogin(page)
  await page.route('**/api/companion**', (route) => route.fulfill({ json: { messages: [] } }))
  const models: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('.glb')) models.push(r.url())
  })
  await page.goto('/ban-dong-hanh')
  await page.getByRole('button', { name: 'Nhân vật 3D' }).press('Enter')
  const choices = page.getByRole('group', { name: 'Chọn chân dung' })
  await page.getByRole('button', { name: 'Xem tất cả (28)' }).press('Enter')
  await expect(choices.getByRole('button')).toHaveCount(28)
  for (const name of ['An', 'Minh', 'Linh', 'Khoa']) {
    await expect(choices.getByRole('button', { name, exact: true })).toHaveCount(0)
  }
  expect(models).toHaveLength(0)
  const selected = choices.getByRole('button', { pressed: true })
  await choices.getByRole('button', { name: 'Hổ Phách' }).press('Enter')
  await expect(selected).toHaveAccessibleName('Hổ Phách')
  await expect(page.getByText('Đang tải Hổ Phách…')).toHaveCount(0, { timeout: 15000 })
  if (await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))) {
    await expect(page.getByRole('img', { name: 'Bạn đồng hành Hổ Phách' })).toBeVisible()
    expect(models).toHaveLength(1)
    expect(models[0]).toMatch(/\/lua\.glb$/)
  } else await expect(page.getByText('Chưa tải được Hổ Phách. Đang dùng Robot.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.reload()
  await expect(selected).toHaveAccessibleName('Hổ Phách')
  await expect(choices.getByRole('button')).toHaveCount(5)
  await page.goto('/goc-hoc-tap/english/luyen-nghe')
  await page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
    .press('Enter')
  await expect(
    page
      .getByRole('dialog', { name: 'Bạn Đồng Hành · Luyện nghe' })
      .getByRole('button', { pressed: true, name: 'Hổ Phách' }),
  ).toBeVisible()
})

test('Giữ tỷ lệ toàn thân, đổi khung khi thử giọng và quay lại dù giảm chuyển động', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockLogin(page)
  await page.route('**/api/companion**', (r) => r.fulfill({ json: { messages: [] } }))
  await page.goto('/ban-dong-hanh')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Nhân vật 3D').press('Enter')
  await button('Xem tất cả (28)').press('Enter')
  await button('Hổ Phách').press('Enter')
  const canvas = page.getByRole('img', { name: 'Bạn đồng hành Hổ Phách' })
  await expect(button('Thử giọng')).toBeVisible({ timeout: 15000 })
  await expect(canvas).toHaveAttribute('data-view', 'full')
  await expect(canvas).toHaveAttribute('data-engine', /^three\.js r\d+$/)
  const size = await canvas.boundingBox()
  expect(size?.width).toBeGreaterThan(0)
  expect(size?.width).toBe(size?.height)
  const full = await canvas.screenshot()
  // Không có vòng vẽ liên tục khi giảm chuyển động. Khi GPU được trả lại,
  // chính renderer phải khôi phục ảnh mà không cần nhấn nút hay đổi kích thước.
  const restored = await canvas.evaluate(async (el: HTMLCanvasElement) => {
    const ext = el.getContext('webgl2')?.getExtension('WEBGL_lose_context')
    if (!ext) return false
    await new Promise<void>((resolve) => {
      el.addEventListener('webglcontextrestored', () => resolve(), { once: true })
      el.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 50), {
        once: true,
      })
      ext.loseContext()
    })
    return true
  })
  if (restored) expect((await canvas.screenshot()).equals(full)).toBe(true)
  await button('Thử giọng').press('Enter')
  await expect(canvas).toHaveAttribute('data-view', 'portrait')
  expect((await canvas.screenshot()).equals(full)).toBe(false)
  await button('Đóng thử giọng').press('Enter')
  await expect(canvas).toHaveAttribute('data-view', 'full')
  expect((await canvas.screenshot()).equals(full)).toBe(true)

  await page.goto('/goc-hoc-tap/english/luyen-nghe')
  await page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
    .press('Enter')
  const panel = page.getByRole('dialog', { name: 'Bạn Đồng Hành · Luyện nghe' })
  await expect(canvas).toHaveAttribute('data-view', 'full')
  await expect(button('Thử giọng')).toBeVisible({ timeout: 15000 })
  let finish!: () => void
  const reply = new Promise<void>((resolve) => {
    finish = resolve
  })
  await page.route('**/api/companion', async (route) => {
    await reply
    await route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: done\ndata: {"reply":"Hãy nghe câu đầu."}\n\n',
    })
  })
  await panel.getByLabel('Câu hỏi của bạn').fill('Gợi ý cho mình')
  await panel.getByRole('button', { name: 'Gửi câu hỏi' }).click()
  try {
    await expect(canvas).toHaveAttribute('data-view', 'portrait')
  } finally {
    finish()
  }
  await expect(panel.getByText('Hãy nghe câu đầu.')).toBeVisible()
  await expect(canvas).toHaveAttribute('data-view', 'full')
})

test('Mất ngữ cảnh đồ hoạ không được trả lại thì chuyển sang Robot kèm báo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockLogin(page)
  await page.route('**/api/companion**', (r) => r.fulfill({ json: { messages: [] } }))
  await page.goto('/ban-dong-hanh')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Nhân vật 3D').press('Enter')
  await button('Samurai').press('Enter')
  const canvas = page.getByRole('img', { name: 'Bạn đồng hành Samurai' })
  await expect(button('Thử giọng')).toBeVisible({ timeout: 15000 })
  await canvas.evaluate((el: HTMLCanvasElement) =>
    el.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(),
  )
  await expect(page.getByText('Chưa tải được Samurai. Đang dùng Robot.')).toBeVisible({
    timeout: 10000,
  })
  await expect(canvas).toHaveCount(0)
  await expect(page.locator('canvas').first()).toBeVisible()
  // Chọn nhân vật khác vẫn dựng được bằng ngữ cảnh mới.
  await button('Lục Diệp').press('Enter')
  await expect(page.getByRole('img', { name: 'Bạn đồng hành Lục Diệp' })).toBeVisible()
  await expect(button('Thử giọng')).toBeVisible({ timeout: 15000 })
})
