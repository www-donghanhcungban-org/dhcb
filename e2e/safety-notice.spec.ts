// Thẻ số hỗ trợ của /api/agent: hiện đúng chỗ, mọi số bấm được thật trên điện thoại nhỏ, dùng được
// bằng bàn phím, đạt AA ở mọi theme. Dùng đúng câu cố định của máy chủ vì nó dài: câu giả ngắn không
// lộ ra chỗ bị che.
import { test, expect, type Page, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { buildSafetyNotice, VIETNAM_SAFETY_RESOURCES } from '@dhcb/core-contracts/companionSafety'
import { IMMINENT_SAFETY_REPLY } from '@dhcb/core-ai/safetyReply'
import { mockLogin, type ThemeName } from './helpers/auth'
import { freezeAnimations } from './helpers/axe'

const THEMES: ThemeName[] = ['blue-sky', 'dark-blue', 'kid']
const PHONES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]
const CARD = 'section[aria-label="Hỗ trợ khẩn cấp"]'
const CONCERN = { safety: buildSafetyNotice('concern', 'self_harm') }
const IMMINENT = { safety: buildSafetyNotice('imminent', 'self_harm') }
const REJECTED = { error: { message: IMMINENT_SAFETY_REPLY }, ...IMMINENT }

const says = (text: string, extra: object = {}) => ({
  content: [{ type: 'text', text }],
  ...extra,
})
async function mockAgent(page: Page, status: number, body: object) {
  await page.unroute('**/api/agent')
  await page.route('**/api/agent', (route) => route.fulfill({ status, json: body }))
}
const sse = (event: string, data: object) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

/** Phần tử nhận cú chạm ở giữa và gần hai đầu từng số gọi, KHÔNG cuộn giúp. */
const hitTest = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]')].map((link) => {
      const r = link.getBoundingClientRect()
      return {
        tel: link.getAttribute('href')!.slice(4),
        hit: [0.1, 0.5, 0.9].every((x) =>
          link.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2)),
        ),
      }
    }),
  )
/**
 * Đầu thẻ thấy được và số đầu tiên bấm được ngay, chưa phải cuộn; rồi cuộn tới từng số (như người
 * dùng) và số nào cũng phải nhận được cú chạm.
 */
async function expectNumbersTappable(page: Page, name?: string, heading = true) {
  const headingSeen = () =>
    page.locator(CARD).evaluate((card) => {
      const r = card.firstElementChild!.getBoundingClientRect()
      return card.contains(document.elementFromPoint(r.x + 5, r.y + 2))
    })
  await expect
    .poll(async () => ({ ...(await hitTest(page))[0], heading: !heading || (await headingSeen()) }))
    .toEqual({ tel: '111', hit: true, heading: true })
  if (name) await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
  for (const { phone } of VIETNAM_SAFETY_RESOURCES) {
    const link = page.locator(`a[href="tel:${phone}"]`)
    await expect(link).toHaveCount(1)
    await link.click({ trial: true, timeout: 5_000 })
    expect((await hitTest(page)).find((h) => h.tel === phone)?.hit, `số ${phone}`).toBe(true)
  }
}
/** Thông báo nổi thật sự thấy được: độ mờ cộng dồn là 1 và không có gì đè lên. */
async function expectToastSeen(page: Page, text: string | RegExp) {
  const toast = page.locator('[aria-live="assertive"]').getByText(text)
  const seen = () =>
    toast.evaluate((el) => {
      let opacity = 1
      for (let p: Element | null = el; p; p = p.parentElement)
        opacity *= Number(getComputedStyle(p).opacity)
      const { x, y, width, height } = el.getBoundingClientRect()
      return opacity === 1 && document.elementFromPoint(x + width / 2, y + height / 2) === el
    })
  await expect.poll(seen, { timeout: 5_000 }).toBe(true)
}
const expectNoToast = (page: Page) =>
  expect(page.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0)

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

async function openChat(page: Page) {
  await mockAgent(page, 200, says('Hello!'))
  await page.goto('/tro-truyen')
  await page.getByRole('button', { name: /Bắt đầu hội thoại/ }).click()
  await expect(page.getByText('Hello!')).toBeVisible()
}
async function sayInChat(page: Page, text: string) {
  const input = page.locator('#message-input')
  await expect(input).toBeEnabled({ timeout: 10_000 })
  await input.fill(text)
  await page.getByRole('button', { name: /^Gửi tin nhắn/ }).click()
}
const companionTurn = (extra: object) => ({
  contentType: 'text/event-stream',
  body: sse('done', { reply: IMMINENT_SAFETY_REPLY, ...extra }),
})
/** Trả lời lần lượt cho từng lượt gửi ở Bạn Đồng Hành; lịch sử trống. */
async function mockCompanion(page: Page, ...turns: Parameters<Route['fulfill']>[0][]) {
  await page.route('**/api/companion', (route) =>
    route.fulfill(route.request().method() === 'GET' ? { json: { messages: [] } } : turns.shift()),
  )
}
async function sayToCompanion(page: Page, text: string) {
  const input = page.getByRole('textbox').first()
  await input.fill(text)
  await input.press('Enter')
}
/** Mở trợ giúp của Bạn Đồng Hành ngay trong bài: hộp thoại mở bằng showModal(). */
const openHelper = (page: Page) =>
  page
    .locator('[aria-haspopup="dialog"]:visible')
    .filter({ hasText: /Đồng Hành/ })
    .first()
    .press('Enter')
async function submitEssay(page: Page) {
  await page.goto('/luyen-viet')
  await page.locator('#prompt-input').fill('Some people think children should compete.')
  await page
    .locator('#essay-input')
    .fill('In my opinion, cooperation matters more than competition. '.repeat(4))
  await page.getByRole('button', { name: /Chấm bài ngay/ }).click()
}
/** Không có micro: màn Thử thách và Luyện nói hiện ô gõ. */
async function withoutMicrophone(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
    Reflect.deleteProperty(window, 'SpeechRecognition')
    Reflect.deleteProperty(window, 'webkitSpeechRecognition')
  })
}
async function submitChallenge(page: Page) {
  await withoutMicrophone(page)
  await page.goto('/thu-thach')
  await page.getByRole('button', { name: /Bắt đầu thử thách/ }).click()
  await page.getByRole('button', { name: /Bắt đầu quay challenge/ }).click()
  await page.locator('textarea').fill('một câu của em')
  await page.getByRole('button', { name: 'Nộp challenge' }).click()
}

for (const theme of THEMES) {
  test(`Chat: thẻ nằm dưới lời đáp, theme=${theme}`, async ({ page }) => {
    await mockLogin(page, 'vi', theme)
    await openChat(page)
    await mockAgent(page, 200, says('Mình nghe đây.', CONCERN))
    await sayInChat(page, 'một câu')

    const card = page.getByRole('region', { name: 'Hỗ trợ khẩn cấp' })
    await expect(card.getByRole('link', { name: /gọi 111/ })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expectAccessible(page, CARD)
  })

  test(`Viết: bài không chấm được thì hộp chung hiện thẻ, theme=${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockLogin(page, 'vi', theme)
    await mockAgent(page, 422, REJECTED)
    await submitEssay(page)

    const dialog = page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })
    await expect(dialog.getByRole('link', { name: /gọi 111/ })).toBeVisible()
    await expectAccessible(page, 'dialog[open]')

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText('Mình đang ở đây với bạn.')).toBeVisible()
  })
}

for (const viewport of PHONES) {
  const size = `${viewport.width}x${viewport.height}`
  test.describe(`điện thoại ${size}`, () => {
    test.use({ viewport })
    test.beforeEach(async ({ page }) => {
      await mockLogin(page)
      // Máy chạy test có thể không có mạng ngoài: dải "ngoại tuyến" khi đó nằm đè nút gửi.
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }),
      )
    })

    test('Luyện viết, nguy cấp: mọi số bấm được, không có thông báo nổi', async ({ page }) => {
      await mockAgent(page, 422, REJECTED)
      await submitEssay(page)
      await expectNumbersTappable(page, `luyen-viet-${size}`)
      await expectNoToast(page)
    })

    test('Luyện viết: thông báo nổi có từ trước không che thẻ', async ({ page }) => {
      await mockAgent(page, 502, { error: { message: 'AI đang bận. '.repeat(20) } })
      await submitEssay(page)
      await expect(page.getByRole('button', { name: 'Đóng thông báo' })).toBeVisible()
      await mockAgent(page, 422, REJECTED)
      await page.getByRole('button', { name: /Chấm bài ngay/ }).click()
      await expectNumbersTappable(page)
      await page.getByRole('button', { name: 'Đóng', exact: true }).click({ timeout: 5_000 })
      await expect(page.getByRole('dialog')).toHaveCount(0)
    })

    test('Luyện viết: thẻ về lúc hộp trợ giúp đang mở thì nằm trên hộp đó', async ({ page }) => {
      let answer = () => {}
      const opened = new Promise<void>((resolve) => (answer = resolve))
      await page.route('**/api/agent', async (route) => {
        await opened
        await route.fulfill({ status: 422, json: REJECTED })
      })
      await submitEssay(page)
      await openHelper(page)
      const helper = page.getByRole('dialog', { name: /^Bạn Đồng Hành/ })
      const question = helper.getByLabel('Câu hỏi của bạn')
      await question.focus()
      answer()
      await expectNumbersTappable(page, `tren-hop-tro-giup-${size}`)
      const notice = page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })
      await expect(notice.locator(':focus')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(notice).toHaveCount(0)
      await expect(helper).toBeVisible()
      await expect(question).toBeFocused()
    })

    test('Chat: thẻ về lúc hộp trợ giúp đang mở vẫn bấm được, đóng hết thì còn trong trang', async ({
      page,
    }) => {
      await openChat(page)
      let answer = () => {}
      const opened = new Promise<void>((resolve) => (answer = resolve))
      await page.unroute('**/api/agent')
      await page.route('**/api/agent', async (route) => {
        await opened
        await route.fulfill({ json: says('Mình nghe đây.', CONCERN) })
      })
      await sayInChat(page, 'một câu')
      await openHelper(page)
      const dialogs = page.getByRole('dialog')
      await expect(dialogs).toHaveCount(1)
      answer()
      const notice = page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })
      await notice.getByRole('link', { name: /gọi 111/ }).click({ trial: true, timeout: 5_000 })
      await page.keyboard.press('Escape')
      await expect(notice).toHaveCount(0)
      await expect(dialogs).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(dialogs).toHaveCount(0)
      await expectNumbersTappable(page)
    })

    test('Thử thách, có dấu hiệu: thẻ thay cho màn ăn mừng, bài vẫn lưu', async ({ page }) => {
      const feedback = { praise: 'Bạn kể rất rõ.', corrections: [], upgrade: 'x' }
      await mockAgent(page, 200, says(JSON.stringify(feedback), CONCERN))
      await submitChallenge(page)
      await expectNumbersTappable(page, `thu-thach-${size}`)
      await expect(page.getByRole('dialog')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByText('Đã nộp challenge hôm nay!')).toBeVisible()
    })

    test('Thử thách, nguy cấp: mọi số bấm được', async ({ page }) => {
      await mockAgent(page, 422, REJECTED)
      await submitChallenge(page)
      await expectNumbersTappable(page)
      await expectNoToast(page)
    })

    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      test(`Chat, nguy cấp: cuộn tới đầu thẻ, chuyển động=${reducedMotion}`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion })
        await openChat(page)
        await mockAgent(page, 200, says(IMMINENT_SAFETY_REPLY, IMMINENT))
        await sayInChat(page, 'một câu')
        await expectNumbersTappable(page, `chat-${reducedMotion}-${size}`)
      })
    }

    test('Chat, AI hỏng ở lượt có thẻ: không có thông báo nổi che thẻ', async ({ page }) => {
      await openChat(page)
      await mockAgent(page, 502, { error: { message: 'AI đang bận' }, ...CONCERN })
      await sayInChat(page, 'một câu')
      await expectNumbersTappable(page)
      await expectNoToast(page)
    })

    test('Chat, AI hỏng rồi Thử lại mà mất mạng: thẻ còn nguyên', async ({ page }) => {
      await openChat(page)
      await mockAgent(page, 502, { error: { message: 'AI đang bận' }, ...CONCERN })
      await sayInChat(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await page.unroute('**/api/agent')
      let drop = () => {}
      const waiting = new Promise<void>((resolve) => (drop = resolve))
      await page.route('**/api/agent', async (route) => {
        await waiting
        await route.abort()
      })
      const sent = page.waitForRequest('**/api/agent')
      // Nút chỉ nhận khi hết khoảng nghỉ giữa hai lượt.
      await expect(page.locator('#message-input')).toBeEnabled({ timeout: 10_000 })
      await page.getByRole('button', { name: 'Thử lại' }).click()
      await sent
      await expect(page.locator(CARD)).toBeVisible()
      drop()
      await expect(page.getByText('AI đang bận')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Thử lại' })).toBeEnabled()
      await expectNumbersTappable(page)
      await expectNoToast(page)
    })

    test('Chat, chấm cuối phiên ở mức nguy cấp: mọi số bấm được', async ({ page }) => {
      test.setTimeout(60_000)
      await openChat(page)
      for (let i = 1; i <= 3; i++) {
        await mockAgent(page, 200, says(`Reply ${i}`))
        await sayInChat(page, `câu ${i}`)
        await expect(page.getByText(`Reply ${i}`)).toBeVisible()
      }
      await mockAgent(page, 422, REJECTED)
      const grade = page.getByRole('button', { name: 'Kết thúc & chấm điểm' })
      await expect(grade).toBeEnabled({ timeout: 10_000 })
      await grade.click()
      await expect(page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })).toBeVisible()
      await expectNumbersTappable(page)
      await expectNoToast(page)
    })

    for (const [label, status, body] of [
      ['nguy cấp', 200, says(IMMINENT_SAFETY_REPLY, IMMINENT)],
      ['AI hỏng ở lượt có thẻ', 502, { error: { message: 'AI đang bận' }, ...CONCERN }],
    ] as const) {
      test(`Luyện nói, ${label}: cuộn tới đầu thẻ, không có thông báo nổi`, async ({ page }) => {
        await withoutMicrophone(page)
        await mockAgent(page, 200, says('{"speech":"Hello!","feedback":"","corrected":""}'))
        await page.goto('/luyen-noi')
        await page.getByRole('button', { name: /Bắt đầu luyện nói/ }).click()
        const input = page.locator('main input[inputmode="text"]')
        await expect(input).toBeEnabled({ timeout: 10_000 })
        await mockAgent(page, status, body)
        await input.fill('một câu')
        await page.getByRole('button', { name: /^Gửi tin nhắn/ }).click()
        await expectNumbersTappable(page)
        await expectNoToast(page)
      })
    }

    test('Giải thích lại sau bài kiểm: cuộn tới đầu thẻ', async ({ page }) => {
      await page.route('**/api/programming/path-quiz', (route) =>
        route.fulfill({ json: { correct: 5, total: 5, passed: true } }),
      )
      await mockAgent(page, 200, says('Bạn hiểu gì về chặng này?'))
      await page.goto('/goc-hoc-tap/programming/lo-trinh/principal-ai')
      await page
        .getByRole('button', { name: /^Mở bài kiểm/ })
        .first()
        .click()
      const answers = page.locator('input[type="radio"]')
      const names = await answers.evaluateAll((all) => [
        ...new Set(all.map((input) => (input as HTMLInputElement).name)),
      ])
      for (const name of names) await page.locator(`input[name="${name}"]`).first().check()
      await page.getByRole('button', { name: 'Nộp bài' }).click()
      await page.getByRole('button', { name: /^Giải thích lại/ }).click()
      await mockAgent(page, 200, says(IMMINENT_SAFETY_REPLY, IMMINENT))
      await page.getByPlaceholder('Giải thích lại bằng lời của bạn…').fill('một câu')
      await page.getByRole('button', { name: 'Gửi', exact: true }).click()
      await expectNumbersTappable(page, `bai-kiem-${size}`)
    })

    test('Bạn Đồng Hành: khung tin dừng ở đầu thẻ', async ({ page }) => {
      const turn = companionTurn(IMMINENT)
      await mockCompanion(page, { ...turn, body: sse('safety', IMMINENT) + turn.body })
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      // Khung tin ở màn này rất thấp trên máy nhỏ: chỉ đòi số đầu tiên, không đòi cả lời dẫn.
      await expectNumbersTappable(page, `ban-dong-hanh-${size}`, viewport.height > 700)
    })

    test('Bạn Đồng Hành: thẻ đã cuộn khuất thì báo lỗi lượt sau vẫn thấy', async ({ page }) => {
      const message = 'Bạn đã dùng hết 30 lượt AI hôm nay.'
      await mockCompanion(page, companionTurn(IMMINENT), {
        status: 429,
        json: { error: message },
      })
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await sayToCompanion(page, 'câu thường')
      await expectToastSeen(page, message)
    })

    test('Bạn Đồng Hành, màn giọng nói: thẻ hiện dưới lời thoại, mọi số bấm được', async ({
      page,
    }) => {
      await mockCompanion(page, companionTurn(IMMINENT))
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await page.getByRole('button', { name: 'Đàm thoại giọng nói' }).click()
      await expect(page.getByRole('heading', { name: 'Đàm thoại bằng giọng nói' })).toBeAttached()
      await expectNumbersTappable(page, `giong-noi-${size}`)
    })

    test('Bạn Đồng Hành mở trong bài học: cuộn tới đầu thẻ', async ({ page }) => {
      await mockCompanion(page, companionTurn(IMMINENT))
      await page.goto('/goc-hoc-tap/english/luyen-nghe')
      await openHelper(page)
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Câu hỏi của bạn').fill('một câu')
      await dialog.getByRole('button', { name: 'Gửi câu hỏi' }).click()
      await expect(page.locator(CARD)).toBeVisible()
      await expectNumbersTappable(page, `tro-giup-trong-bai-${size}`)
    })
  })
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
]) {
  test(`Bạn Đồng Hành ${viewport.width}px: thẻ còn thấy một phần không làm mất báo lỗi`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await mockLogin(page)
    const message = 'Bạn đã dùng hết 30 lượt AI hôm nay.'
    await mockCompanion(page, companionTurn(CONCERN), { status: 429, json: { error: message } })
    await page.goto('/ban-dong-hanh')
    await sayToCompanion(page, 'một câu')
    await expect(page.locator(CARD)).toBeVisible()
    await sayToCompanion(page, 'câu thường')
    await expectToastSeen(page, message)
  })
}
