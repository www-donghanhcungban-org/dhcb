// Thẻ số hỗ trợ của /api/agent: hiện đúng chỗ, mọi số bấm được thật trên điện thoại nhỏ, dùng được
// bằng bàn phím, đạt AA ở mọi theme. Dùng đúng câu cố định của máy chủ vì nó dài: câu giả ngắn không
// lộ ra chỗ bị che.
import { test, expect, type Page, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { buildSafetyNotice, VIETNAM_SAFETY_RESOURCES } from '@dhcb/core-contracts/companionSafety'
import { IMMINENT_SAFETY_REPLY } from '@dhcb/core-ai/safetyReply'
import { mockLogin, type ThemeName } from './helpers/auth'
import { freezeAnimations } from './helpers/axe'
import { fakeMic } from './helpers/fakeMic'
import { muteTts } from './helpers/tts'

const THEMES: ThemeName[] = ['blue-sky', 'dark-blue', 'kid']
const PHONES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]
const CARD = 'section[aria-label="Hỗ trợ khẩn cấp"]'
const CONCERN = { safety: buildSafetyNotice('concern', 'self_harm') }
const IMMINENT = { safety: buildSafetyNotice('imminent', 'self_harm') }
const REJECTED = { error: { message: IMMINENT_SAFETY_REPLY }, ...IMMINENT }
const LIMIT = 'Bạn đã dùng hết lượt hôm nay. Thử lại vào ngày mai nhé.'
const BUSY = 'AI đang bận'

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
/** Có chỗ mang câu này THẤY được: trong màn, không mờ, không bị gì đè. Không cuộn giúp. */
async function expectSeen(page: Page, text: string) {
  const seen = () =>
    page.getByText(text).evaluateAll((all) =>
      all.some((el) => {
        let opacity = 1
        for (let p: Element | null = el; p; p = p.parentElement)
          opacity *= Number(getComputedStyle(p).opacity)
        const { x, y } = el.getBoundingClientRect()
        return opacity === 1 && document.elementFromPoint(x + 4, y + 6) === el
      }),
    )
  await expect.poll(seen, { message: `thấy "${text}"`, timeout: 5_000 }).toBe(true)
}
/** Khối lỗi + thẻ của bài kiểm dừng ngay dưới thanh đầu trang: không bị đè, cũng không cách xa. */
async function expectBelowHeader(page: Page) {
  const gap = () =>
    page.locator(CARD).evaluate((card) => {
      const bar = document.querySelector('.app-header')!.getBoundingClientRect()
      return card.parentElement!.getBoundingClientRect().top - bar.bottom
    })
  await expect.poll(gap).toBeGreaterThanOrEqual(0)
  expect(await gap()).toBeLessThan(24)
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
async function openSpeaking(page: Page) {
  await withoutMicrophone(page)
  await mockAgent(page, 200, says('{"speech":"Hello!","feedback":"","corrected":""}'))
  await page.goto('/luyen-noi')
  await page.getByRole('button', { name: /Bắt đầu luyện nói/ }).click()
}
async function sayInSpeaking(page: Page, text: string) {
  const input = page.locator('main input[inputmode="text"]')
  await expect(input).toBeEnabled({ timeout: 10_000 })
  await input.fill(text)
  await page.getByRole('button', { name: /^Gửi tin nhắn/ }).click()
}
async function askHelper(page: Page, text: string) {
  const dialog = page.getByRole('dialog', { name: /^Bạn Đồng Hành/ })
  await dialog.getByLabel('Câu hỏi của bạn').fill(text)
  await dialog.getByRole('button', { name: 'Gửi câu hỏi' }).click()
}
/** Tới ô "giải thích lại" sau khi đạt bài kiểm chặng. */
async function openQuizTalk(page: Page) {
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
  await expect(page.getByPlaceholder('Giải thích lại bằng lời của bạn…')).toBeVisible()
}
async function explainInQuiz(page: Page, text: string) {
  await page.getByPlaceholder('Giải thích lại bằng lời của bạn…').fill(text)
  await page.getByRole('button', { name: 'Gửi', exact: true }).click()
}
/** Mất mạng giữa chừng: dải "ngoại tuyến" hiện trong thanh đầu trang, làm nó cao thêm. */
async function goOffline(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    window.dispatchEvent(new Event('offline'))
  })
  await expect(page.getByText(/^Bạn đang ngoại tuyến/)).toBeVisible()
}
/** Yêu cầu tới `url` treo tới khi gọi hàm trả về. */
async function holdReply(page: Page, url: string, reply: Parameters<Route['fulfill']>[0]) {
  let answer = () => {}
  const waiting = new Promise<void>((resolve) => (answer = resolve))
  await page.unroute(url)
  await page.route(url, async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { messages: [] } })
    await waiting
    // Đăng xuất làm ứng dụng ngắt yêu cầu: không còn ai nhận.
    await route.fulfill(reply).catch(() => {})
  })
  return answer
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

/** Trình duyệt tự nhận diện giọng nói (Phỏng vấn ngược dùng đường này): nghe xong một câu là dừng. */
async function submitInterview(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: ((e: object) => void) | null = null
      onend: (() => void) | null = null
      start() {
        const heard = Object.assign([{ transcript: 'một câu', confidence: 1 }], { isFinal: true })
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [heard] })
          this.onend?.()
        }, 20)
      }
      stop() {}
      abort() {}
    }
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition'])
      Object.defineProperty(window, name, { configurable: true, value: FakeRecognition })
  })
  await page.goto('/luyen-tap')
  await page
    .getByRole('button', { name: /Phỏng vấn ngược/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Trả lời bằng giọng nói' }).click()
  await page.getByRole('button', { name: 'AI chấm điểm' }).click()
}
/** Đóng vai một bài hội thoại hai lượt rồi chấm. */
async function submitRolePlay(page: Page) {
  const lesson = {
    id: 1,
    title: 'Bài thử',
    situation: 'Hai người chào nhau.',
    speakerAGender: 'female',
    speakerBGender: 'male',
  }
  const turns = [
    { speaker: 'A', en: 'Hi Tom', vi: 'Chào Tom' },
    { speaker: 'B', en: 'Hi Lan', vi: 'Chào Lan' },
  ]
  const names = { speakerAName: { vi: 'Lan', en: 'Lan' }, speakerBName: { vi: 'Tom', en: 'Tom' } }
  await muteTts(page)
  await fakeMic(page)
  await page.route('**/api/stt', (route) => route.fulfill({ json: { text: 'một câu' } }))
  await page.route('**/api/plan-features', (route) =>
    route.fulfill({ json: { catalog: [], flags: {}, updatedAt: '1970-01-01T00:00:00.000Z' } }),
  )
  await page.route('**/data/lessons/index.json', (route) =>
    route.fulfill({ json: [{ ...lesson, turnCount: 2, chunk: 0, idx: 0 }] }),
  )
  await page.route('**/data/lessons/chunk-000.json', (route) =>
    route.fulfill({ json: [{ ...lesson, ...names, turns }] }),
  )
  await page.goto('/goc-hoc-tap/english/bai-hoc?lesson=1')
  await page.getByRole('button', { name: 'Đóng vai' }).click()
  await page.getByRole('button', { name: 'Tom', exact: true }).click()
  await page.getByRole('button', { name: 'Bấm để nói câu này' }).click()
  await page.getByRole('button', { name: 'Dừng ghi âm' }).click()
  await page.getByRole('button', { name: 'Kết thúc & chấm điểm' }).click()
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

    test('Chat: lượt kèm thẻ và lỗi về lúc hộp trợ giúp đang mở, đóng hết sau 12 giây vẫn thấy lỗi', async ({
      page,
    }) => {
      test.setTimeout(60_000)
      await openChat(page)
      let answer = () => {}
      const opened = new Promise<void>((resolve) => (answer = resolve))
      await page.unroute('**/api/agent')
      await page.route('**/api/agent', async (route) => {
        await opened
        await route.fulfill({ status: 502, json: { error: { message: BUSY }, ...CONCERN } })
      })
      await sayInChat(page, 'một câu')
      await page.waitForTimeout(400) // ô nhập vừa nhận tiêu điểm thì khung tin còn cuộn thêm sau 300 ms
      await openHelper(page)
      const dialogs = page.getByRole('dialog')
      await expect(dialogs).toHaveCount(1)
      answer()
      await expect(page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })).toBeVisible()
      await page.waitForTimeout(12_000) // thông báo nổi đã hết giờ
      await expectNoToast(page)
      await page.keyboard.press('Escape')
      await expect(dialogs).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(dialogs).toHaveCount(0)
      await expectSeen(page, BUSY)
      await page.screenshot({ path: test.info().outputPath(`chat-dong-het-${size}.png`) })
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

    for (const [screen, open, say] of [
      ['Chat', openChat, sayInChat],
      ['Luyện nói', openSpeaking, sayInSpeaking],
    ] as const)
      test(`${screen}, hai lượt liền đều hỏng: thấy đúng lỗi từng lượt, lỗi cũ không bật lại`, async ({
        page,
      }) => {
        test.setTimeout(60_000)
        await open(page)
        await mockAgent(page, 502, { error: { message: BUSY }, ...CONCERN })
        await say(page, 'một câu')
        await expectNumbersTappable(page)
        await expectSeen(page, BUSY)
        const second = 'Máy chủ đang nghỉ'
        await mockAgent(page, 502, { error: { message: second } })
        await say(page, 'câu thường')
        await expectSeen(page, second)
        await expect(page.getByText(BUSY)).toHaveCount(0)
        await expect(page.locator(CARD)).toHaveCount(1)
        // Thông báo nổi hết giờ thì lỗi trong trang vẫn thấy, và không có gì bật lên thay.
        await expect(page.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(0, {
          timeout: 15_000,
        })
        await expectSeen(page, second)
      })

    test('Chat, AI hỏng: ô nhập tự nhận tiêu điểm, trừ lượt có thẻ', async ({ page }) => {
      await openChat(page)
      const input = page.locator('#message-input')
      await mockAgent(page, 502, { error: { message: BUSY } })
      await sayInChat(page, 'câu thường')
      await expect(input).toBeFocused()
      await mockAgent(page, 502, { error: { message: BUSY }, ...CONCERN })
      await sayInChat(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await expect(input).toBeEnabled()
      await page.waitForTimeout(300) // tiêu điểm được đặt muộn 50 ms
      await expect(input).not.toBeFocused()
    })

    // Máy chủ từ chối vì hết lượt mà câu có dấu hiệu: 429 kèm thẻ.
    const LIMITED = { error: { message: LIMIT }, ...CONCERN }
    for (const [screen, open, say] of [
      ['Chat', openChat, sayInChat],
      ['Luyện nói', openSpeaking, sayInSpeaking],
      ['Bài kiểm chặng', openQuizTalk, explainInQuiz],
    ] as const)
      test(`${screen}, hết lượt: thấy cả thẻ lẫn báo hết lượt`, async ({ page }) => {
        await open(page)
        await mockAgent(page, 429, LIMITED)
        await say(page, 'một câu')
        await expect(page.locator(CARD)).toBeVisible()
        await expectSeen(page, LIMIT)
        await expect(page.getByText('lỗi kết nối')).toHaveCount(0)
        await expectNumbersTappable(page, `het-luot-${screen}-${size}`)
      })

    for (const [screen, submit] of [
      ['Luyện viết', submitEssay],
      ['Thử thách', submitChallenge],
      ['Phỏng vấn ngược', submitInterview],
      ['Đóng vai', submitRolePlay],
    ] as const)
      test(`${screen}, hết lượt: hộp thẻ, đóng xong thấy ngay báo hết lượt`, async ({ page }) => {
        await mockAgent(page, 429, LIMITED)
        await submit(page)
        await expectNumbersTappable(page)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expectSeen(page, LIMIT)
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
      await expect(page.getByText(BUSY)).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Thử lại' })).toBeEnabled()
      await expectSeen(page, 'Không kết nối được máy chủ')
      await expectNumbersTappable(page)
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
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expectSeen(page, 'Mình đang ở đây với bạn.')
    })

    test('Luyện nói, nguy cấp: cuộn tới đầu thẻ, không có thông báo nổi', async ({ page }) => {
      await openSpeaking(page)
      await mockAgent(page, 200, says(IMMINENT_SAFETY_REPLY, IMMINENT))
      await sayInSpeaking(page, 'một câu')
      await expectNumbersTappable(page)
      await expectNoToast(page)
    })

    test('Luyện nói bằng micro: thẻ còn trên màn thì vẫn thấy báo không nhận diện được', async ({
      page,
    }) => {
      await fakeMic(page)
      await page.route('**/api/stt', (route) => route.fulfill({ json: { text: 'một câu' } }))
      await mockAgent(page, 200, says('{"speech":"Hello!","feedback":"","corrected":""}'))
      await page.goto('/luyen-noi')
      await page.getByRole('button', { name: /Bắt đầu luyện nói/ }).click()
      const mic = page.getByRole('button', { name: 'Bắt đầu ghi âm', exact: true })
      await expect(mic).toBeEnabled({ timeout: 10_000 })
      await mockAgent(page, 200, says('{"speech":"Mình nghe đây."}', CONCERN))
      await mic.click()
      await page.getByRole('button', { name: 'Dừng ghi âm' }).click()
      await expectNumbersTappable(page)
      await page.unroute('**/api/stt')
      await page.route('**/api/stt', (route) => route.fulfill({ json: { text: '' } }))
      await expect(mic).toBeEnabled({ timeout: 10_000 })
      await mic.click()
      await page.getByRole('button', { name: 'Dừng ghi âm' }).click()
      await expectSeen(page, 'Không nghe rõ, thử nói lại nhé.')
    })

    test('Giải thích lại sau bài kiểm: cuộn tới đầu thẻ', async ({ page }) => {
      await openQuizTalk(page)
      await mockAgent(page, 200, says(IMMINENT_SAFETY_REPLY, IMMINENT))
      await explainInQuiz(page, 'một câu')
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
      await mockCompanion(page, companionTurn(IMMINENT), {
        status: 429,
        json: { error: LIMIT },
      })
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await sayToCompanion(page, 'câu thường')
      await expectSeen(page, LIMIT)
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

    test('Bạn Đồng Hành, hết lượt: thấy cả thẻ lẫn báo hết lượt', async ({ page }) => {
      await mockCompanion(page, { status: 429, json: { error: LIMIT, ...CONCERN } })
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await expectSeen(page, LIMIT)
      await expectNumbersTappable(page, `ban-dong-hanh-het-luot-${size}`, viewport.height > 700)
    })

    test('Bạn Đồng Hành, màn giọng nói: thẻ còn trên màn thì vẫn thấy lỗi của lượt nói sau', async ({
      page,
    }) => {
      await fakeMic(page)
      const heard = ['một câu', 'câu thường', '']
      await page.route('**/api/stt', (route) => route.fulfill({ json: { text: heard.shift() } }))
      await mockCompanion(page, companionTurn(CONCERN), { status: 429, json: { error: LIMIT } })
      await page.goto('/ban-dong-hanh')
      await page.getByRole('button', { name: 'Đàm thoại giọng nói' }).click()
      const speak = async () => {
        await page.locator('main').getByRole('button', { name: 'Nhấn để nói' }).click()
        await page.locator('main').getByRole('button', { name: 'Dừng ghi âm' }).click()
      }
      await speak()
      await expect(page.locator(CARD)).toBeVisible()
      await expectNumbersTappable(page)
      // Đầu thẻ nằm dưới hẳn thanh đầu trang dính ở mép trên.
      const belowBar = () =>
        page.locator(CARD).evaluate((card) => {
          card.parentElement!.scrollIntoView({ block: 'start', behavior: 'instant' })
          const bar = document.querySelector('.app-header')!.getBoundingClientRect()
          return card.getBoundingClientRect().top - bar.bottom
        })
      expect(await belowBar()).toBeGreaterThanOrEqual(0)
      await goOffline(page)
      await expect.poll(belowBar).toBeGreaterThanOrEqual(0)
      await page.screenshot({ path: test.info().outputPath(`giong-noi-ngoai-tuyen-${size}.png`) })
      await speak()
      await expectSeen(page, LIMIT)
      await speak()
      await expectSeen(page, 'Không nghe rõ, thử nói lại nhé.')
      await expect(page.getByRole('button', { name: 'Đóng thông báo' })).toHaveCount(1)
      await expect(page.locator(CARD)).toHaveCount(1)
    })

    test('Bạn Đồng Hành mở trong bài học: cuộn tới đầu thẻ', async ({ page }) => {
      await mockCompanion(page, companionTurn(IMMINENT))
      await page.goto('/goc-hoc-tap/english/luyen-nghe')
      await openHelper(page)
      await askHelper(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await expectNumbersTappable(page, `tro-giup-trong-bai-${size}`)
    })

    for (const [when, first] of [
      ['chưa có thẻ', []],
      ['đã có thẻ', [companionTurn(CONCERN)]],
    ] as const)
      test(`Trợ giúp trong bài, AI hỏng khi ${when}: thấy báo lỗi`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' }) // cuộn thẳng tới đích
        await mockCompanion(page, ...first, { status: 502, json: { error: BUSY } })
        await page.goto('/goc-hoc-tap/english/luyen-nghe')
        await openHelper(page)
        if (first.length > 0) {
          await askHelper(page, 'một câu')
          await expect(page.locator(CARD)).toBeVisible()
        }
        await askHelper(page, 'câu thường')
        await expectSeen(page, BUSY)
        await expect(page.locator(CARD)).toHaveCount(first.length)
        await page.screenshot({
          path: test.info().outputPath(`tro-giup-hong-${first.length}-${size}.png`),
        })
      })

    // Lượt đang chờ thì người học bỏ đi chỗ khác; máy chủ trả thẻ sau đó.
    const voiceView = async (page: Page) => {
      await page.getByRole('button', { name: 'Đàm thoại giọng nói' }).click()
      await expect(page.getByRole('heading', { name: 'Đàm thoại bằng giọng nói' })).toBeAttached()
    }
    const otherPage = async (page: Page) => {
      await page.getByRole('link', { name: 'Ôn tập' }).filter({ visible: true }).first().click()
      await expect(page.getByRole('heading', { name: 'Ôn tập hôm nay' })).toBeVisible()
    }
    for (const [leaving, inLesson, leave] of [
      ['đổi sang màn giọng nói', false, voiceView],
      ['rời trang', false, otherPage],
      ['đóng hộp trợ giúp', true, (page: Page) => page.keyboard.press('Escape')],
    ] as const)
      test(`Bạn Đồng Hành, ${leaving} trong lúc chờ: thẻ vẫn hiện, mọi số bấm được`, async ({
        page,
      }) => {
        let answer = () => {}
        const left = new Promise<void>((resolve) => (answer = resolve))
        await page.route('**/api/companion', async (route) => {
          if (route.request().method() === 'GET') return route.fulfill({ json: { messages: [] } })
          await left
          return route.fulfill(companionTurn(CONCERN))
        })
        const sent = page.waitForRequest(
          (r) => r.url().endsWith('/api/companion') && !!r.postData(),
        )
        if (inLesson) {
          await page.goto('/goc-hoc-tap/english/luyen-nghe')
          await openHelper(page)
          await askHelper(page, 'một câu')
        } else {
          await page.goto('/ban-dong-hanh')
          await sayToCompanion(page, 'một câu')
        }
        await sent
        await leave(page)
        await expect(page.getByRole('dialog')).toHaveCount(0)
        answer()
        await expect(page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })).toBeVisible()
        await expectNumbersTappable(page, `roi-${leaving}-${size}`)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(page.getByText(IMMINENT_SAFETY_REPLY.slice(0, 20))).toHaveCount(0)
      })

    for (const [order, bannerFirst] of [
      ['dải ngoại tuyến có trước', true],
      ['dải ngoại tuyến hiện sau', false],
    ] as const)
      test(`Bài kiểm chặng, ${order}: báo lỗi vẫn thấy được`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' }) // cuộn thẳng tới đích, không thấy nhờ đang trượt qua
        await openQuizTalk(page)
        if (bannerFirst) await goOffline(page)
        await mockAgent(page, 429, LIMITED)
        await explainInQuiz(page, 'một câu')
        await expect(page.locator(CARD)).toBeVisible()
        if (bannerFirst) await expectBelowHeader(page)
        else await goOffline(page)
        await expectSeen(page, LIMIT)
        await expectNumbersTappable(
          page,
          `bai-kiem-${bannerFirst ? 'dai-truoc' : 'dai-sau'}-${size}`,
        )
      })

    test('Bài kiểm chặng khi dùng bàn phím: khối lỗi nằm sát dưới thanh đầu trang, không chừa đôi', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await openQuizTalk(page)
      await page.keyboard.press('Tab')
      await expect(page.locator('html[data-kbd-nav]')).toHaveCount(1)
      await mockAgent(page, 429, LIMITED)
      const answer = page.getByPlaceholder('Giải thích lại bằng lời của bạn…')
      await answer.fill('một câu')
      await answer.press('Tab')
      await page.keyboard.press('Enter')
      await expect(page.locator(CARD)).toBeVisible()
      await expectBelowHeader(page)
    })

    // Máy dùng chung: thẻ của người vừa rời đi không được hiện cho người kế tiếp.
    const talks = [
      ['Bạn Đồng Hành', '**/api/companion', companionTurn(CONCERN)],
      ['Chat', '**/api/agent', { json: says('x', CONCERN) }],
    ] as const
    async function sendThenOpenProfile(page: Page, url: string, reply: object) {
      const agent = url.endsWith('agent')
      if (agent) await openChat(page)
      const answer = await holdReply(page, url, reply)
      if (!agent) await page.goto('/ban-dong-hanh')
      const sent = page.waitForRequest((r) => r.url().endsWith(url.slice(2)) && !!r.postData())
      await (agent ? sayInChat : sayToCompanion)(page, 'một câu')
      await sent
      await page.getByRole('button', { name: /Trang cá nhân/ }).click()
      await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible() // trang cũ đã gỡ hẳn
      return answer
    }
    for (const [screen, url, reply] of talks) {
      test(`${screen}: thẻ về lúc máy chủ đang xử lý đăng xuất thì không hiện`, async ({
        page,
      }) => {
        const answer = await sendThenOpenProfile(page, url, reply)
        let finish = () => {}
        const waiting = new Promise<void>((resolve) => (finish = resolve))
        let loggedOut = false
        await page.route('**/api/auth', async (route) => {
          if (route.request().postDataJSON()?.action !== 'logout')
            return route.fulfill({ status: 401, json: {} })
          await waiting
          loggedOut = true
          return route.fulfill({ json: {} })
        })
        await page.route('**/api/auth?action=me', (route) =>
          loggedOut ? route.fulfill({ status: 401, json: {} }) : route.fallback(),
        )
        const leaving = page.waitForRequest((r) => r.url().endsWith('/api/auth') && !!r.postData())
        await page.getByRole('button', { name: 'Đăng xuất' }).click()
        await leaving
        answer()
        await page.waitForTimeout(700)
        await expect(page.locator(CARD)).toHaveCount(0)
        finish()
        await expect(page).toHaveURL(/login/)
        await page.waitForTimeout(700)
        await expect(page.locator(CARD)).toHaveCount(0)
        await page.screenshot({ path: test.info().outputPath(`dang-xuat-${screen}-${size}.png`) })
      })

      test(`${screen}: thẻ đang mở, thẻ trình duyệt khác đăng xuất thì gỡ ngay`, async ({
        page,
        context,
      }) => {
        const answer = await sendThenOpenProfile(page, url, reply)
        answer()
        await expect(page.locator(CARD)).toBeVisible()
        await page.route('**/api/auth', (route) => route.fulfill({ status: 401, json: {} }))
        const other = await context.newPage()
        await other.route('**/*', (route) =>
          route.fulfill({ contentType: 'text/html', body: '<p>thẻ khác</p>' }),
        )
        await other.goto('/')
        await other.evaluate(() => localStorage.removeItem('gsa_session_present_v1'))
        await expect(page).toHaveURL(/login/)
        await page.waitForTimeout(500)
        await expect(page.locator(CARD)).toHaveCount(0, { timeout: 1 })
      })
    }

    // Thẻ trình duyệt khác đổi phiên (localStorage + sự kiện) trong lúc màn này đang mở.
    const changeSession = (page: Page, marker: string | null) =>
      page.evaluate((value) => {
        const key = 'gsa_session_present_v1'
        const oldValue = localStorage.getItem(key)
        if (value) localStorage.setItem(key, value)
        else localStorage.removeItem(key)
        window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value }))
      }, marker)

    test('Bài kiểm chặng: đăng nhập lại ở thẻ khác rồi gửi câu mới, thẻ của câu mới vẫn hiện', async ({
      page,
    }) => {
      await openQuizTalk(page)
      await mockAgent(page, 502, { error: { message: BUSY }, ...CONCERN })
      await explainInQuiz(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await changeSession(page, 'session:moi')
      await expect(page.locator(CARD)).toHaveCount(0)
      // Vẫn là người đó: chữ đang gõ còn nguyên.
      await expect(page.getByPlaceholder('Giải thích lại bằng lời của bạn…')).toHaveValue('một câu')
      await explainInQuiz(page, 'câu nữa')
      await expectNumbersTappable(page)
    })

    const signedInAs = (page: Page) => page.getByRole('button', { name: /^E2E User/ }).first()

    test('khách đang chờ chấm bài rồi đăng nhập ở thẻ khác: bài và kết quả còn nguyên', async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
      await page.route('**/api/auth', (route) => route.fulfill({ json: { authenticated: false } }))
      const answer = await holdReply(page, '**/api/agent', {
        status: 502,
        json: { error: { message: BUSY } },
      })
      await submitEssay(page)
      await expect(signedInAs(page)).toHaveCount(0)
      await changeSession(page, 'session:moi')
      await expect(signedInAs(page)).toBeAttached()
      await expect(page.locator('#essay-input')).toHaveValue(/cooperation/)
      answer()
      await expect(page.getByRole('main').getByText(BUSY)).toBeVisible()
      await expect(page.locator('#essay-input')).toHaveValue(/cooperation/)
    })

    test('khách nhận thẻ số hỗ trợ rồi đăng nhập ở thẻ khác: thẻ đang mở và thẻ về sau đều còn', async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
      await page.route('**/api/auth', (route) => route.fulfill({ json: { authenticated: false } }))
      const answer = await holdReply(page, '**/api/agent', {
        status: 502,
        json: { error: { message: BUSY }, ...CONCERN },
      })
      await submitEssay(page)
      await changeSession(page, 'session:moi')
      await expect(signedInAs(page)).toBeAttached()
      answer()
      await expectNumbersTappable(page)
      await changeSession(page, 'session:lan-hai')
      await expect(page.locator(CARD)).toHaveCount(0)
    })

    test('khách đang luyện nói có thẻ rồi đăng nhập ở thẻ khác: thẻ còn; tài khoản bị thay thì mất', async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
      await page.route('**/api/auth', (route) => route.fulfill({ json: { authenticated: false } }))
      await openSpeaking(page)
      await mockAgent(page, 200, says(IMMINENT_SAFETY_REPLY, IMMINENT))
      await sayInSpeaking(page, 'một câu')
      await expectNumbersTappable(page)
      await expect(signedInAs(page)).toHaveCount(0)
      await changeSession(page, 'session:moi')
      await expect(signedInAs(page)).toBeAttached()
      await expectNumbersTappable(page, `luyen-noi-dang-nhap-${size}`)
      await changeSession(page, 'session:lan-hai')
      await expect(page.locator(CARD)).toHaveCount(0)
    })

    for (const [screen, open, say] of [
      ['Luyện nói', openSpeaking, sayInSpeaking],
      ['Chat', openChat, sayInChat],
    ] as const)
      test(`${screen}: khách có thẻ rồi đăng ký tài khoản mới ở thẻ khác, thẻ theo sang trang chào hỏi`, async ({
        page,
      }) => {
        await mockLogin(page, 'vi', undefined, { onboarded: false })
        await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
        await page.route('**/api/auth', (route) =>
          route.fulfill({ json: { authenticated: false } }),
        )
        await open(page)
        await mockAgent(page, 200, says(IMMINENT_SAFETY_REPLY, IMMINENT))
        await say(page, 'một câu')
        await expectNumbersTappable(page)
        await changeSession(page, 'session:moi')
        await expect(page).toHaveURL(/onboarding/)
        await expectNumbersTappable(page, `dang-ky-moi-${screen}-${size}`)
        await changeSession(page, 'session:lan-hai')
        await expect(page.locator(CARD)).toHaveCount(0)
      })

    test('khách đang trò chuyện rồi đăng nhập ở thẻ khác: hội thoại và chữ đang gõ còn', async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.removeItem('gsa_session_present_v1'))
      await page.route('**/api/auth', (route) => route.fulfill({ json: { authenticated: false } }))
      await openChat(page)
      await expect(page.locator('#message-input')).toBeEnabled({ timeout: 10_000 })
      await page.locator('#message-input').fill('câu dở dang')
      await changeSession(page, 'session:moi')
      await expect(signedInAs(page)).toBeAttached()
      await expect(page.locator('#message-input')).toHaveValue('câu dở dang')
      await expect(page.getByText('Hello!')).toBeVisible()
    })

    test('máy chủ lỗi khi hỏi lại phiên: bài đang viết còn; đăng xuất thì vẫn mất', async ({
      page,
    }) => {
      await page.goto('/luyen-viet')
      await page.locator('#essay-input').fill('bài của em')
      await expect(signedInAs(page)).toBeAttached()
      await page.route(/\/api\/auth/, (route) => route.fulfill({ status: 503, json: {} }))
      const asked = page.waitForResponse(/action=me/)
      await changeSession(page, 'session:moi')
      await asked
      await page.waitForTimeout(300)
      await expect(signedInAs(page)).toBeAttached()
      await expect(page.locator('#essay-input')).toHaveValue('bài của em')
      await changeSession(page, null)
      await expect(signedInAs(page)).toHaveCount(0)
      await expect(page.locator('#essay-input')).toHaveValue('')
    })

    for (const [screen, open, box] of [
      ['Bài kiểm chặng', openQuizTalk, 'textarea[placeholder^="Giải thích lại"]'],
      ['Chat', openChat, '#message-input'],
      ['Luyện nói', openSpeaking, 'main input[inputmode="text"]'],
      ['Luyện viết', (page: Page) => page.goto('/luyen-viet'), '#essay-input'],
      [
        'Chạy thử mã',
        (page: Page) => page.goto('/goc-hoc-tap/programming/chay-thu'),
        'main textarea >> nth=0',
      ],
    ] as const)
      test(`${screen}: đăng xuất ở thẻ khác thì chữ người trước đang gõ không còn trên màn`, async ({
        page,
      }) => {
        await open(page)
        const input = page.locator(box)
        await expect(input).toBeEnabled({ timeout: 10_000 })
        await input.fill('chữ của người trước')
        await page.route('**/api/auth', (route) => route.fulfill({ status: 401, json: {} }))
        await changeSession(page, null)
        const left = () =>
          page
            .locator('input, textarea')
            .evaluateAll(
              (all) =>
                all.filter((el) => (el as HTMLInputElement).value === 'chữ của người trước').length,
            )
        await expect.poll(left).toBe(0)
      })

    test('Bạn Đồng Hành: thẻ về lúc hộp Minh bạch ngữ cảnh đang mở vẫn bấm được', async ({
      page,
    }) => {
      const context = { requestId: 'r1', items: [], tokenUsed: 5, tokenBudget: 100 }
      await mockCompanion(page, {
        contentType: 'text/event-stream',
        body: sse('done', { reply: 'Chào bạn.', targetDomain: 'general', contextPackage: context }),
      })
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'câu thường')
      await expect(page.getByText('Chào bạn.')).toBeVisible()
      const answer = await holdReply(page, '**/api/companion', companionTurn(CONCERN))
      await sayToCompanion(page, 'một câu')
      await page.getByRole('button', { name: /5\/100 tokens/ }).click()
      await expect(page.getByRole('dialog')).toHaveCount(1)
      answer()
      const notice = page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })
      await notice.getByRole('link', { name: /gọi 111/ }).click({ trial: true, timeout: 5_000 })
      await page.screenshot({ path: test.info().outputPath(`minh-bach-${size}.png`) })
      await page.keyboard.press('Escape')
      await expect(notice).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(1)
    })

    test('Bạn Đồng Hành: luồng đứt giữa chừng, thông báo thành công sau đó không xoá dấu vết lỗi', async ({
      page,
    }) => {
      const action = {
        id: '11111111-1111-4111-8111-111111111111',
        personId: '11111111-1111-4111-8111-111111111112',
        capabilityId: 'life.goal',
        action: 'Tạo mục tiêu',
        targetDomain: 'life',
        payload: {},
        riskLevel: 'low',
        status: 'pending',
        createdAt: '2026-12-25T00:00:00.000Z',
        schemaVersion: 1,
      }
      await mockCompanion(page, companionTurn({ proposedActions: [action], ...CONCERN }), {
        contentType: 'text/event-stream',
        body: sse('chunk', { delta: 'Mình nghĩ là bạn nên' }),
      })
      await page.route('**/api/proposed-actions', (route) =>
        route.fulfill({ json: { action: { ...action, status: 'committed' } } }),
      )
      await page.goto('/ban-dong-hanh')
      await sayToCompanion(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await sayToCompanion(page, 'câu thường')
      const failed = page.getByText('Lỗi khi gửi yêu cầu tới Companion')
      await expect(failed).toHaveCount(2) // trong bong bóng và ở thông báo nổi
      await page.getByRole('button', { name: 'Xác nhận' }).click()
      await expect(page.getByText(/^Đã xác nhận tác vụ/)).toBeVisible()
      await expect(failed).toHaveCount(1)
      await failed.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`luong-dut-${size}.png`) })
      await expect(page.getByText('Mình nghĩ là bạn nên')).toBeVisible()
    })

    test('Trợ giúp trong bài, hết lượt rồi gửi lại mà mất mạng: thẻ và báo lỗi đều thấy', async ({
      page,
    }) => {
      await mockCompanion(page, { status: 429, json: { error: LIMIT, ...CONCERN } })
      await page.goto('/goc-hoc-tap/english/luyen-nghe')
      await openHelper(page)
      await askHelper(page, 'một câu')
      await expect(page.locator(CARD)).toBeVisible()
      await expectSeen(page, LIMIT)
      await expectNumbersTappable(page, `tro-giup-het-luot-${size}`)
      await page.unroute('**/api/companion')
      let drop = () => {}
      const waiting = new Promise<void>((resolve) => (drop = resolve))
      await page.route('**/api/companion', async (route) => {
        await waiting
        await route.abort()
      })
      await askHelper(page, 'một câu')
      await expect(page.getByText('Đang tìm gợi ý…')).toBeVisible()
      await expect(page.locator(CARD)).toHaveCount(1)
      drop()
      await expectSeen(page, 'Không kết nối được máy chủ')
      await expectNumbersTappable(page)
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
    await mockCompanion(page, companionTurn(CONCERN), { status: 429, json: { error: LIMIT } })
    await page.goto('/ban-dong-hanh')
    await sayToCompanion(page, 'một câu')
    await expect(page.locator(CARD)).toBeVisible()
    await sayToCompanion(page, 'câu thường')
    await expectSeen(page, LIMIT)
  })
}
