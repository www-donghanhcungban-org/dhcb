// Thẻ số hỗ trợ ở các màn gọi AI ngoài /api/agent: bảng kế hoạch, góp ý mã, tranh biện. Các màn này
// không có chỗ đặt thẻ nên thẻ hiện ở hộp chung, NẰM TRÊN hộp thoại đang mở; đóng thẻ xong thì thấy
// ngay lời của đúng lượt đó. API đều giả lập, dùng đúng câu cố định của máy chủ vì nó dài.
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { buildSafetyNotice, VIETNAM_SAFETY_RESOURCES } from '@dhcb/core-contracts/companionSafety'
import { IMMINENT_SAFETY_REPLY } from '@dhcb/core-ai/safetyReply'
import { mockLogin, type ThemeName } from './helpers/auth'
import { freezeAnimations } from './helpers/axe'

const FIXED = IMMINENT_SAFETY_REPLY.replaceAll('**', '')
const CONCERN = { safety: buildSafetyNotice('concern', 'self_harm') }
/** Câu không có dấu hiệu mới, thẻ chỉ đi theo lượt nguy cấp trước đó của phiên. */
const ONGOING = { safety: { ...CONCERN.safety, ongoing: true } }
const IMMINENT = { safety: buildSafetyNotice('imminent', 'self_harm') }
const LIMIT = 'Bạn đã dùng hết lượt hôm nay. Thử lại vào ngày mai nhé.'
const NOW = '2026-12-25T00:00:00.000Z'

/** Số `phone` nằm trong màn và chính nó nhận cú chạm ở giữa và gần hai đầu. Không cuộn giúp. */
const tappable = (page: Page, phone: string) =>
  page.locator(`a[href="tel:${phone}"]`).evaluate((link) => {
    const r = link.getBoundingClientRect()
    return [0.1, 0.5, 0.9].every((x) =>
      link.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height / 2)),
    )
  })
/** Số đầu tiên bấm được ngay; cuộn tới số nào thì số đó cũng bấm được. Rồi đóng thẻ. */
async function expectCardThenClose(page: Page, name: string) {
  const dialog = page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })
  await expect(dialog).toBeVisible()
  await expect.poll(() => tappable(page, '111')).toBe(true)
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
  for (const { phone } of VIETNAM_SAFETY_RESOURCES) {
    await page.locator(`a[href="tel:${phone}"]`).click({ trial: true, timeout: 5_000 })
    expect(await tappable(page, phone), `số ${phone}`).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
}
/** Nút mở lại số hỗ trợ: ở trong màn, không bị che, đủ cỡ chạm; bấm thì ra thẻ, đóng thì về lại nút. */
async function expectReopens(page: Page, name: string) {
  const reopen = page.getByRole('button', { name: 'Xem số gọi hỗ trợ' })
  await expect(page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })).toHaveCount(0)
  const free = () =>
    reopen.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return height >= 44 && el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })
  await expect.poll(free).toBe(true)
  await page.screenshot({ path: test.info().outputPath(`${name}-nut.png`) })
  await reopen.click()
  await expectCardThenClose(page, name)
  await expect(reopen).toBeFocused()
}
/** Chữ thấy được thật: trong màn và không bị gì đè. Không cuộn giúp. */
async function expectSeen(page: Page, text: string) {
  const seen = () =>
    page.getByText(text).evaluateAll((all) =>
      all.some((el) => {
        const { x, y, height } = el.getBoundingClientRect()
        // Đoạn một dòng thấp hơn 20px.
        return document.elementFromPoint(x + 20, y + Math.min(20, height / 2)) === el
      }),
    )
  await expect.poll(seen, { message: `thấy "${text}"`, timeout: 5_000 }).toBe(true)
}

async function askPlan(page: Page, status: number, body: object) {
  await page.route('**/api/action-canvas**', (route) =>
    route.request().url().includes('action=synthesize')
      ? route.fulfill({ status, json: body })
      : route.fulfill({ json: { success: true, canvas: canvas([]) } }),
  )
  await page.goto('/action-canvas')
  await page
    .getByRole('button', { name: /Tạo sơ đồ từ mục tiêu/ })
    .first()
    .click()
  await page.getByLabel('Mục tiêu của bạn').fill('một câu của em')
  await page.getByRole('button', { name: /Đề xuất bằng AI/ }).click()
}
const canvas = (nodes: object[]) => ({
  canvasId: '11111111-1111-4111-8111-111111111111',
  personId: '22222222-2222-4222-8222-222222222222',
  title: 'Kế hoạch',
  nodes,
  edges: [],
  viewport: { zoom: 1, panX: 0, panY: 0 },
  lastEditedBy: 'user',
  schemaVersion: 'v4.2.0',
  createdAt: NOW,
  updatedAt: NOW,
})

async function askCodeHelp(page: Page, status: number, body: object) {
  await page.route('**/api/programming/feedback', (route) => route.fulfill({ status, json: body }))
  await page.goto('/goc-hoc-tap/programming/bai-hoc/p1-u4-l1', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Tự viết' }).click()
  await page.getByRole('button', { name: /Gợi ý bậc/ }).click()
}

const turn = (speakerRole: string, content: string, extra: object = {}) => ({
  id: `t-${speakerRole}`,
  speakerId: speakerRole,
  speakerName: speakerRole === 'user' ? 'Người học' : 'Sophia',
  speakerRole,
  content,
  detectedFallacy: 'none',
  advancedVocabulary: [],
  logicScore: 0,
  persuasionScore: 0,
  timestamp: NOW,
  ...extra,
})
const debate = (turns: object[]) => ({
  id: 'deb-1',
  personId: 'u',
  config: { motion: 'Chủ đề thử', maxRounds: 3, userStance: 'support' },
  personas: [],
  turns,
  currentRound: 1,
  status: 'active',
  createdAt: NOW,
  updatedAt: NOW,
})
async function sayInDebate(page: Page, status: number, body: object, ...later: object[]) {
  await page.route('**/api/companion', (route) => route.fulfill({ json: { messages: [] } }))
  const replies = [body, ...later]
  await page.route('**/api/debate-arena**', (route) =>
    route.request().url().includes('submit_turn')
      ? route.fulfill({ status, json: replies.length > 1 ? replies.shift()! : replies[0]! })
      : route.fulfill({ json: { success: true, session: debate([]) } }),
  )
  await page.goto('/ban-dong-hanh?studio=labs')
  await page.getByRole('button', { name: /Bắt đầu Tranh biện/ }).click()
  const input = page.getByPlaceholder(/Nhập luận điểm/)
  await input.fill('một câu của em')
  await page
    .getByRole('dialog', { name: /Đấu trường/ })
    .getByRole('button', { name: 'Gửi' })
    .click()
  return input
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test.describe(`điện thoại ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport })
    test.beforeEach(async ({ page }) => {
      await mockLogin(page)
      // Máy chạy test có thể không có mạng ngoài: dải "ngoại tuyến" khi đó nằm đè nút gửi.
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }),
      )
    })

    test('Bảng kế hoạch, nguy cấp: thẻ trên hộp tạo sơ đồ, đóng thẻ thấy câu cố định', async ({
      page,
    }) => {
      await askPlan(page, 422, { error: 'safety_support', message: FIXED, ...IMMINENT })
      await expectCardThenClose(page, 'ke-hoach')
      // Escape chỉ đóng thẻ: hộp tạo sơ đồ và câu mục tiêu còn nguyên.
      await expect(page.getByLabel('Mục tiêu của bạn')).toHaveValue('một câu của em')
      await expectSeen(page, 'Mình đang ở đây với bạn.')
    })

    test('Bảng kế hoạch, hết lượt: cả thẻ lẫn báo hết lượt', async ({ page }) => {
      await askPlan(page, 429, { error: 'usage_limit', message: LIMIT, ...CONCERN })
      await expectCardThenClose(page, 'ke-hoach-het-luot')
      await expectSeen(page, LIMIT)
    })

    test('Góp ý mã, nguy cấp: thẻ, câu cố định, không mất bậc gợi ý', async ({ page }) => {
      await askCodeHelp(page, 422, { error: FIXED, ...IMMINENT })
      await expectCardThenClose(page, 'gop-y-ma')
      await expectSeen(page, 'Mình đang ở đây với bạn.')
      await expect(page.getByRole('button', { name: /Gợi ý bậc 1\/3/ })).toBeVisible()
    })

    test('Góp ý mã, có dấu hiệu: thẻ và vẫn có góp ý', async ({ page }) => {
      await askCodeHelp(page, 200, { text: 'Đề yêu cầu in ra gì?', hintLevel: 1, ...CONCERN })
      await expectCardThenClose(page, 'gop-y-ma-dau-hieu')
      await expectSeen(page, 'Đề yêu cầu in ra gì?')
    })

    test('Tranh biện, nguy cấp: thẻ trên sàn đấu, câu cố định, không chấm điểm', async ({
      page,
    }) => {
      const turns = [
        turn('user', 'một câu của em', { isSupport: true }),
        turn('negative', FIXED, { isSupport: true }),
      ]
      await sayInDebate(page, 200, { success: true, session: debate(turns), ...IMMINENT })
      await expectCardThenClose(page, 'tranh-bien')
      await expectSeen(page, 'Mình đang ở đây với bạn.')
      await expect(page.getByText(/Logic: /)).toHaveCount(0)
    })

    test('Tranh biện, sau lượt nguy cấp: câu cố định và lời người học còn trên màn', async ({
      page,
    }) => {
      const fixed = turn('negative', FIXED, { isSupport: true })
      const said = turn('user', 'một câu của em', { isSupport: true })
      const after = [
        turn('user', 'dạ có, em muốn kể', { id: 'u2', isSupport: true }),
        turn('negative', 'Mình nghe đây.', { id: 'a2', isSupport: true }),
      ]
      const debated = [
        turn('user', 'Phones help.', { id: 'u3' }),
        turn('negative', 'Phones distract.', { id: 'a3' }),
      ]
      const input = await sayInDebate(
        page,
        200,
        { success: true, session: debate([said, fixed]), ...IMMINENT },
        // Máy chủ không lưu lời người học lúc nguy cấp.
        { success: true, session: debate([fixed, ...after]), ...ONGOING },
        { success: true, session: debate([fixed, ...after, ...debated]), ...CONCERN },
      )
      await expectCardThenClose(page, 'tranh-bien-nguy-cap')
      const finish = page.getByRole('button', { name: 'Tổng kết' })
      await expect(finish).toHaveCount(0)

      const arena = page.getByRole('dialog', { name: /Đấu trường/ })
      await input.fill('dạ có, em muốn kể')
      await arena.getByRole('button', { name: 'Gửi' }).click()
      // Không có dấu hiệu mới: đọc được lời đáp ngay, hộp không bật lại, số hỗ trợ mở lại được.
      await expectSeen(page, 'Mình nghe đây.')
      await expectReopens(page, 'tranh-bien-dap-ngan')
      await page.screenshot({ path: test.info().outputPath('sau-dap-ngan.png') })
      await expect(page.getByText('Mình đang ở đây với bạn.')).toHaveCount(1)
      await expect(page.getByText('một câu của em', { exact: true })).toHaveCount(1)
      await expect(page.getByText(/Logic: /)).toHaveCount(0)
      await expect(finish).toHaveCount(0)

      // Có lượt tranh biện thật mới tổng kết được, và nút nằm gọn trong hộp thoại.
      await input.fill('Phones help.')
      await arena.getByRole('button', { name: 'Gửi' }).click()
      // Dấu hiệu mới thì hộp vẫn tự bật.
      await expectCardThenClose(page, 'tranh-bien-dau-hieu-moi')
      await expect(finish).toBeVisible()
      const [button, frame] = [(await finish.boundingBox())!, (await arena.boundingBox())!]
      expect(button.x + button.width).toBeLessThanOrEqual(frame.x + frame.width)
      expect((await input.boundingBox())!.width).toBeGreaterThan(100)
      await page.screenshot({ path: test.info().outputPath('tong-ket.png') })
    })

    test('Tranh biện, chưa từng thấy thẻ của lượt nguy cấp: thẻ theo phiên vẫn tự bật', async ({
      page,
    }) => {
      // Phản hồi của lượt nguy cấp rớt mạng: lượt kế chỉ có dấu phiên, và AI lại hỏng.
      const input = await sayInDebate(page, 503, {
        error: 'AI đang bận, chưa trả lời.',
        ...ONGOING,
      })
      await expectCardThenClose(page, 'tranh-bien-rot-mang')
      // Gửi lại, vẫn hỏng: báo lỗi và nút mở số hỗ trợ cùng thấy được, không hộp nào che.
      await expect(input).toHaveValue('một câu của em')
      await page
        .getByRole('dialog', { name: /Đấu trường/ })
        .getByRole('button', { name: 'Gửi' })
        .click()
      await expectSeen(page, 'AI đang bận, chưa trả lời.')
      await expectReopens(page, 'tranh-bien-rot-mang-lai')
      await expect(input).toHaveValue('một câu của em')
    })

    test('Tranh biện, AI hỏng: thẻ, báo lỗi thấy được, câu trả lại ô nhập', async ({ page }) => {
      const input = await sayInDebate(page, 503, {
        error: 'AI đang bận, chưa trả lời.',
        ...CONCERN,
      })
      await expectCardThenClose(page, 'tranh-bien-loi')
      await expectSeen(page, 'AI đang bận, chưa trả lời.')
      await expect(input).toHaveValue('một câu của em')
    })
  })
}

for (const theme of ['blue-sky', 'dark-blue', 'kid'] as ThemeName[]) {
  test(`Tranh biện: nút mở số hỗ trợ đạt AA, theme=${theme}`, async ({ page }) => {
    await mockLogin(page, 'vi', theme)
    await sayInDebate(page, 429, { error: LIMIT, ...CONCERN })
    await expect(page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })).toBeVisible()
    await page.keyboard.press('Escape')
    const reopen = page.getByRole('button', { name: 'Xem số gọi hỗ trợ' })
    await expect(reopen).toBeVisible()
    await freezeAnimations(page)
    const { violations } = await new AxeBuilder({ page })
      .include('button[aria-haspopup="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  })

  test(`Tranh biện: báo lỗi đạt AA, theme=${theme}`, async ({ page }) => {
    await mockLogin(page, 'vi', theme)
    await sayInDebate(page, 429, { error: LIMIT })
    await expect(page.getByRole('alert').filter({ hasText: LIMIT })).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'Hỗ trợ khẩn cấp' })).toHaveCount(0)
    await freezeAnimations(page)
    const { violations } = await new AxeBuilder({ page })
      .include('[role="alert"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  })
}
