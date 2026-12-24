// Thẻ số hỗ trợ của /api/agent: hiện đúng chỗ, dùng được bằng bàn phím, đạt AA ở mọi theme.
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { mockLogin, type ThemeName } from './helpers/auth'
import { freezeAnimations } from './helpers/axe'

const THEMES: ThemeName[] = ['blue-sky', 'dark-blue', 'kid']

async function mockAgent(page: Page, status: number, body: object) {
  await page.route('**/api/agent', (route) => route.fulfill({ status, json: body }))
}
/** AA cho mọi phần tử, AAA về tương phản cho chữ nội dung (h/p/li) của thẻ. */
async function expectAccessible(page: Page, card: string) {
  await freezeAnimations(page)
  const aa = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(aa.violations.map((v) => v.id)).toEqual([])
  const aaa = await new AxeBuilder({ page })
    .include(card)
    .withRules(['color-contrast-enhanced'])
    .options({ rules: { 'color-contrast-enhanced': { enabled: true } } })
    .analyze()
  expect(aaa.violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([])
}

for (const theme of THEMES) {
  test(`Chat: thẻ nằm dưới lời đáp, theme=${theme}`, async ({ page }) => {
    await mockLogin(page, 'vi', theme)
    await mockAgent(page, 200, { content: [{ type: 'text', text: 'Hello!' }] })
    await page.goto('/tro-truyen')
    await page.getByRole('button', { name: /Bắt đầu hội thoại/ }).click()
    await expect(page.getByText('Hello!')).toBeVisible()

    await mockAgent(page, 200, {
      content: [{ type: 'text', text: 'Mình nghe đây.' }],
      safety: buildSafetyNotice('concern', 'self_harm'),
    })
    const input = page.locator('#message-input')
    await expect(input).toBeEnabled({ timeout: 10_000 })
    await input.fill('một câu')
    await page.getByRole('button', { name: /^Gửi tin nhắn/ }).click()

    const card = page.getByRole('region', { name: 'Hỗ trợ khẩn cấp' })
    await expect(card.getByRole('link', { name: /gọi 111/ })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectAccessible(page, 'section[aria-label="Hỗ trợ khẩn cấp"]')
  })

  test(`Viết: bài không chấm được thì hộp chung hiện thẻ, theme=${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockLogin(page, 'vi', theme)
    await mockAgent(page, 422, {
      error: { message: 'Mình đang ở đây với bạn.' },
      safety: buildSafetyNotice('imminent', 'self_harm'),
    })
    await page.goto('/luyen-viet')
    await page.locator('#prompt-input').fill('Some people think children should compete.')
    await page
      .locator('#essay-input')
      .fill('In my opinion, cooperation matters more than competition. '.repeat(4))
    await page.getByRole('button', { name: /Chấm bài ngay/ }).click()

    const dialog = page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })
    await expect(dialog.getByRole('link', { name: /gọi 111/ })).toBeVisible()
    await expectAccessible(page, '[role="dialog"]')
    await page.screenshot({ path: test.info().outputPath('dialog.png') })

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Mình đang ở đây với bạn.').first()).toBeVisible()
  })
}
