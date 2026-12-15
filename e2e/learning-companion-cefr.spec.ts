import { expect, test } from '@playwright/test'
import { mockLogin, USER_ID } from './helpers/auth'

for (const width of [390, 1440]) {
  test(`Trợ giúp bám theo chế độ CEFR, không mở trong bài thi ở ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 })
    await mockLogin(page, 'vi', 'blue-sky')
    // Các bộ nạp trước của bài CEFR không được gọi nhà cung cấp trong fixture.
    await page.route('**/api/tts', (route) =>
      route.fulfill({ status: 503, json: { error: 'fixture cục bộ' } }),
    )
    await page.addInitScript((uid) => {
      localStorage.setItem(
        `et_cefr_exams_${uid}`,
        JSON.stringify({
          A1: { passed: true, bestPct: 70, attempts: 1, lastAt: '2026-09-01T00:00:00Z' },
        }),
      )
    }, USER_ID)
    await page.route('**/api/cefr-assessment', (route) =>
      route.fulfill({
        json: {
          attemptId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          expiresAt: Date.now() + 60000,
          questions: [
            {
              key: 'q1',
              part: 'vocab',
              promptKind: 'text',
              prompt: 'Xin chào',
              options: ['hello', 'goodbye'],
            },
          ],
        },
      }),
    )
    const asked: unknown[] = []
    await page.route('**/api/companion', (route) => {
      asked.push(route.request().postDataJSON())
      return route.fulfill({
        contentType: 'text/event-stream',
        body: 'event: done\ndata: {"reply":"Dùng từ mới để đặt một câu."}\n\n',
      })
    })
    await page.goto('/goc-hoc-tap/english/lo-trinh/a1')
    const trigger = page
      .locator('[aria-haspopup="dialog"]:visible')
      .filter({ hasText: /Đồng Hành/ })
      .first()
    await expect(trigger).toBeVisible()
    await trigger.press('Enter')
    const roadmap = page.getByRole('dialog', { name: 'Bạn Đồng Hành · Lộ trình tiếng Anh' })
    await expect(roadmap).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(roadmap).toHaveCount(0)
    expect(asked).toHaveLength(0)
    const vocab = page.getByRole('button', { name: /^❓ Từ để hỏi & giới từ/ })
    await vocab.click()
    await expect(page.getByText('Từ để hỏi & giới từ', { exact: true })).toBeVisible()
    const vocabUrl = page.url()
    await page.screenshot({ path: info.outputPath('truoc-tro-giup.png') })
    await trigger.press('Enter')
    const helper = page.getByRole('dialog', { name: 'Bạn Đồng Hành · Từ vựng CEFR' })
    await expect(helper).toBeVisible()
    await helper.getByLabel('Câu hỏi của bạn').fill('Mình nên ôn thế nào?')
    await helper.getByRole('button', { name: 'Gửi câu hỏi' }).click()
    await expect(helper.getByText('Dùng từ mới để đặt một câu.')).toBeVisible()
    expect(asked).toEqual([
      {
        message: 'Hoạt động: Từ vựng CEFR.\nCâu hỏi của người học: Mình nên ôn thế nào?',
        intent: 'learning_hint',
        domain: 'learning',
        ephemeral: true,
        liveVoice: true,
        tokenBudget: 700,
        stream: true,
      },
    ])
    await page.screenshot({ path: info.outputPath('tro-giup-tu-vung.png') })
    await page.keyboard.press('Escape')
    expect(page.url()).toBe(vocabUrl)
    await expect(page.getByText('Từ để hỏi & giới từ', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Quay lại', exact: true }).click()
    const examUrl = page.url()
    await page.getByRole('button', { name: /Đã qua cấp A1/ }).click()
    await expect(page.getByRole('heading', { name: /Xin chào/ })).toBeVisible()
    expect(page.url()).toBe(examUrl)
    await expect(trigger).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: /Bạn Đồng Hành/ })).toHaveCount(0)
    expect(asked).toHaveLength(1)
  })
}
