import { expect, test } from '@playwright/test'
import { mockLogin } from './helpers/auth'

for (const [width, route, label] of [
  [390, 'luyen-nghe', 'Luyện nghe'],
  [1440, 'luyen-viet', 'Luyện viết'],
  [390, 'luyen-noi', 'Luyện nói'],
  [1440, 'tro-truyen', 'Hội thoại'],
] as const) {
  test(`Bạn Đồng Hành mở ngay trong ${label} ở ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 820 })
    await mockLogin(page)
    let asked = 0
    const models: string[] = []
    page.on('request', (request) => {
      if (/\.glb(?:\?|$)/.test(request.url()) || request.url().includes('/voice-vad/'))
        models.push(request.url())
    })
    await page.route('**/api/companion', async (request) => {
      expect(request.request().method()).toBe('POST')
      asked++
      expect(request.request().postDataJSON()).toEqual({
        message: `Hoạt động: ${label}.\nCâu hỏi của người học: Cho mình một gợi ý.`,
        intent: 'learning_hint',
        domain: 'learning',
        ephemeral: true,
        liveVoice: true,
        tokenBudget: 700,
        stream: true,
      })
      await request.fulfill({
        contentType: 'text/event-stream',
        body:
          'event: chunk\ndata: {"delta":"Mẩu chưa hoàn tất"}\n\n' +
          'event: done\ndata: {"reply":"**Bạn thử lại theo từng bước.**"}\n\n',
      })
    })
    await page.goto('/goc-hoc-tap/english/' + route)
    const original = page.url()
    if (route === 'luyen-viet') await page.locator('#essay-input').fill('Bản nháp riêng không gửi.')
    const trigger = page
      .locator('[aria-haspopup="dialog"]:visible')
      .filter({
        hasText: /Đồng Hành/,
      })
      .first()
    await expect(trigger).toBeVisible()
    expect(models).toHaveLength(0)
    if (route === 'luyen-nghe' || route === 'luyen-viet')
      await page.screenshot({ path: testInfo.outputPath('truoc-khi-mo.png') })
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog', { name: `Bạn Đồng Hành · ${label}` })
    await expect(dialog).toBeVisible()
    expect(page.url()).toBe(original)
    expect(asked).toBe(0)
    const question = dialog.getByLabel('Câu hỏi của bạn')
    await question.fill('Cho mình một gợi ý.')
    await dialog.getByRole('button', { name: 'Gửi câu hỏi' }).click()
    await expect(dialog.getByText('Bạn thử lại theo từng bước.')).toBeVisible()
    await expect(dialog.getByText('Mẩu chưa hoàn tất')).toHaveCount(0)
    expect(asked).toBe(1)
    if (route === 'luyen-nghe' || route === 'luyen-viet')
      await page.screenshot({ path: testInfo.outputPath('tro-giup-trong-bai.png') })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
    if (route === 'luyen-viet')
      await expect(page.locator('#essay-input')).toHaveValue('Bản nháp riêng không gửi.')
    expect(page.url()).toBe(original)
  })
}

test('Trang ôn thi không có lối mở trợ giúp tại chỗ', async ({ page }) => {
  await mockLogin(page)
  await page.goto('/goc-hoc-tap/english/on-thi')
  await expect(page.locator('a[href="/ban-dong-hanh"][aria-haspopup="dialog"]')).toHaveCount(0)
})

test('Đóng rồi mở lại không nhận câu trả lời của lần mở cũ', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockLogin(page)
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/companion', async (route) => {
    await held
    // Trình duyệt có thể đã huỷ fetch trước khi phản hồi thử nghiệm quay về.
    await route
      .fulfill({
        contentType: 'text/event-stream',
        body: 'event: done\ndata: {"reply":"Phản hồi cũ"}\n\n',
      })
      .catch(() => {})
  })
  await page.goto('/goc-hoc-tap/english/luyen-viet')
  const trigger = page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
  await trigger.click()
  const panel = page.getByRole('dialog', { name: 'Bạn Đồng Hành · Luyện viết' })
  await panel.getByLabel('Câu hỏi của bạn').fill('Câu hỏi của lần mở trước')
  const request = page.waitForRequest('**/api/companion')
  await panel.getByRole('button', { name: 'Gửi câu hỏi' }).click()
  await request
  await panel.getByRole('button', { name: 'Đóng' }).click()
  await trigger.click()
  release()
  await expect(panel.getByLabel('Câu hỏi của bạn')).toHaveValue('')
  await expect(panel.getByText('Phản hồi cũ')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Gửi câu hỏi' })).toBeDisabled()
})

test('Chỉ đọc khi bấm và không gửi lại TTS sau khi đóng', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install()
  await mockLogin(page)
  await page.route('**/api/companion', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: done\ndata: {"reply":"**Gợi ý đã kiểm tra.**"}\n\n',
    }),
  )
  const requests: unknown[] = []
  await page.route('**/api/tts', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ status: 429, json: { error: 'Tạm thời bận' } })
  })
  await page.goto('/goc-hoc-tap/english/luyen-viet')
  await page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
    .click()
  const panel = page.getByRole('dialog', { name: 'Bạn Đồng Hành · Luyện viết' })
  await panel.getByLabel('Câu hỏi của bạn').fill('Cho mình gợi ý')
  await panel.getByRole('button', { name: 'Gửi câu hỏi' }).click()
  await expect(panel.getByText('Gợi ý đã kiểm tra.')).toBeVisible()
  expect(requests).toHaveLength(0)
  const first = page.waitForResponse((response) => response.url().endsWith('/api/tts'))
  await panel.getByRole('button', { name: 'Đọc gợi ý' }).click()
  expect((await first).status()).toBe(429)
  await panel.getByRole('button', { name: 'Đóng' }).click()
  // Khoảng thử lại mặc định là 1.2 giây; theo dõi quá cửa sổ đó.
  await page.clock.runFor(1500)
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({ text: 'Gợi ý đã kiểm tra.', ephemeral: true })
})

test('Nút Đóng vẫn trong vùng nhìn khi gợi ý tự cuộn trên màn hình thấp', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await mockLogin(page)
  await page.route('**/api/companion', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body:
        'event: done\ndata: ' +
        JSON.stringify({ reply: 'Đây là gợi ý để bạn thử lại.\n\n'.repeat(34) }) +
        '\n\n',
    }),
  )
  await page.goto('/goc-hoc-tap/english/luyen-viet')
  const trigger = page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
  await trigger.focus()
  await trigger.click()
  const dialog = page.getByRole('dialog', { name: 'Bạn Đồng Hành · Luyện viết' })
  const close = dialog.getByRole('button', { name: 'Đóng', exact: true })
  await expect(close).toBeInViewport({ ratio: 1 })
  const topWithinDialog = () =>
    close.evaluate((button) => {
      const container = button.closest('dialog')!
      return button.getBoundingClientRect().top - container.getBoundingClientRect().top
    })
  await dialog.getByLabel('Câu hỏi của bạn').fill('Cho mình một gợi ý.')
  const before = await topWithinDialog()
  await dialog.getByRole('button', { name: 'Gửi câu hỏi' }).click()
  const reply = dialog.getByRole('region', { name: 'Gợi ý của Bạn Đồng Hành' })
  await expect(reply).toBeInViewport({ ratio: 0.9 })
  await expect(close).toBeInViewport({ ratio: 1 })
  expect(await topWithinDialog()).toBeCloseTo(before, 1)
  expect(await dialog.evaluate((element) => element.scrollTop)).toBe(0)
  await close.click()
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})
