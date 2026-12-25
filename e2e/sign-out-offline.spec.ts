import AxeBuilder from '@axe-core/playwright'
import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { mockLogin } from './helpers/auth'

// Đăng xuất khi mạng hỏng (changelog 0780). `/api/auth` giả giữ cookie phiên HttpOnly thật trong trình
// duyệt, nên "có tự vào lại không" được trả lời bằng đúng thứ trình duyệt gửi đi.
type Fault = 'offline' | 'slow' | 'late' | 500 | null
const NOTICE = 'Máy chủ chưa xác nhận việc đăng xuất'
const COOKIE = 'HttpOnly; Path=/; SameSite=Lax'

async function serveAuth(context: BrowserContext) {
  const server = { fault: null as Fault, alive: new Set(['me']), calls: [] as string[] }
  const profile = (id: string) => ({
    id: `e2e-${id}`,
    email: `${id}@example.com`,
    name: id === 'me' ? 'Mẹ Lan' : 'Bé An',
    plan: 'free',
    onboarded: true,
    createdAt: 1,
  })
  await context.route(/\/api\/auth(\?|$)/, async (route) => {
    const request = route.request()
    const body = request.method() === 'POST' ? (request.postDataJSON() as { action: string }) : null
    const action = body?.action ?? new URL(request.url()).searchParams.get('action')!
    server.calls.push(action)
    if (server.fault === 'offline') return route.abort('internetdisconnected')
    const cookie = (await request.allHeaders()).cookie ?? ''
    const session = /session_token=(\w+)/.exec(cookie)?.[1]
    if (action === 'logout') {
      if (server.fault === 'slow') return // không bao giờ trả lời
      if (server.fault === 'late') {
        server.fault = null // chỉ lượt đầu về muộn
        await new Promise((done) => setTimeout(done, 6_000))
      } else if (server.fault) return route.fulfill({ status: 500, json: { error: 'x' } })
      server.alive.delete(session ?? '')
      return route.fulfill({
        json: { ok: true },
        headers: { 'set-cookie': `session_token=; Max-Age=0; ${COOKIE}` },
      })
    }
    if (action === 'login') {
      server.alive.add('con')
      return route.fulfill({
        json: { authenticated: true, user: profile('con') },
        headers: { 'set-cookie': `session_token=con; ${COOKIE}` },
      })
    }
    if (action === 'session-from-cookie' && !session)
      return route.fulfill({ json: { authenticated: false } })
    if (!session || !server.alive.has(session))
      return route.fulfill({ status: 401, json: { error: 'Unauthorized' } })
    return route.fulfill({
      json: action === 'me' ? profile(session) : { authenticated: true, user: profile(session) },
    })
  })
  return server
}

const shown = (page: Page, name: string) =>
  page.getByRole('main').getByText(name, { exact: true }).first()

/** Đã đăng nhập bằng cookie; dấu phiên do ứng dụng tự đặt như lần mở trang thật. */
async function signedIn(page: Page) {
  await mockLogin(page)
  await page.unroute('**/api/auth?action=me')
  await page.addInitScript(() => {
    // Máy chạy test có thể báo ngoại tuyến; dải "Đang học offline" khi đó nằm đè lên nút.
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
    if (!sessionStorage.getItem('e2e-da-mo')) localStorage.removeItem('gsa_session_present_v1')
    sessionStorage.setItem('e2e-da-mo', '1')
    // mockLogin đặt dấu này ở mọi lần tải; ở đây chỉ ứng dụng được đặt.
    if (localStorage.getItem('gsa_session_present_v1') === 'session:e2e')
      localStorage.removeItem('gsa_session_present_v1')
  })
  await page.context().addCookies([
    {
      name: 'session_token',
      value: 'me',
      url: 'http://localhost',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
  const server = await serveAuth(page.context())
  await page.goto('/trang-ca-nhan')
  await expect(shown(page, 'Mẹ Lan')).toBeVisible()
  return server
}
const signOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
}
const notice = (page: Page) => page.getByRole('status').filter({ hasText: NOTICE })
async function expectSignedOut(page: Page) {
  await page.goto('/trang-ca-nhan')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.locator('input[type="email"]')).toBeVisible()
  await expect(page.getByText('Mẹ Lan')).toHaveCount(0)
}
const backOnline = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')))

test('mạng tốt: đăng xuất xong không báo gì, không để lại cờ', async ({ page }) => {
  const server = await signedIn(page)
  await signOut(page)
  await expect.poll(() => server.alive.size).toBe(0)
  await expect.poll(() => page.evaluate(() => document.cookie)).not.toContain('dhcb_signed_out')
  await expectSignedOut(page)
  await expect(notice(page)).toHaveCount(0)
})

for (const fault of ['offline', 500] as const) {
  test(`${fault}: báo rõ, không tự vào lại, có mạng thì tự thu hồi`, async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 640 })
    const server = await signedIn(page)
    server.fault = fault
    await signOut(page)
    await expect(notice(page)).toBeVisible()
    await expect(page.locator('input[type="email"]')).toBeVisible()
    await page.screenshot({
      path: info.outputPath(`bao-chua-xac-nhan-${fault}.png`),
      animations: 'disabled',
    })
    const results = await new AxeBuilder({ page }).include('[data-sign-out-notice]').analyze()
    expect(results.violations).toEqual([])
    await expect(page.locator('input[type="email"]')).toBeVisible()
    await page.reload()
    await expectSignedOut(page)
    await expect(notice(page)).toBeVisible()
    expect(server.alive.has('me')).toBe(true)

    server.fault = null
    await backOnline(page)
    await expect(notice(page)).toHaveCount(0)
    expect(server.alive.size).toBe(0)
    await expectSignedOut(page)
  })
}

test('bấm "Gửi lại ngay" thu hồi được phiên', async ({ page }) => {
  const server = await signedIn(page)
  server.fault = 500
  await signOut(page)
  server.fault = null
  await notice(page).getByRole('button', { name: 'Gửi lại ngay' }).click()
  await expect(notice(page)).toHaveCount(0)
  expect(server.alive.size).toBe(0)
})

test('máy chủ không trả lời: rời trang hồ sơ ngay, hết hạn chờ thì báo', async ({ page }) => {
  const server = await signedIn(page)
  server.fault = 'slow'
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/, { timeout: 3_000 })
  await expect(notice(page)).toBeVisible({ timeout: 12_000 })
})

test('mở lại trang sau khi có mạng: thu hồi trước rồi mới vào trang khách', async ({ page }) => {
  const server = await signedIn(page)
  server.fault = 'offline'
  await signOut(page)
  await expect(notice(page)).toBeVisible()
  server.fault = null
  server.calls = []
  await page.goto('/')
  await expect.poll(() => server.alive.size).toBe(0)
  expect(server.calls[0]).toBe('logout')
  await expectSignedOut(page)
})

test('hai thẻ: thẻ kia cũng thoát ngay và không thẻ nào tự vào lại', async ({ page, context }) => {
  const server = await signedIn(page)
  const other = await context.newPage()
  await other.goto('/trang-ca-nhan')
  await expect(shown(other, 'Mẹ Lan')).toBeVisible()
  server.fault = 'offline'
  await signOut(page)
  await expect(other).toHaveURL(/\/login$/)
  await expect(notice(other)).toBeVisible()
  await expectSignedOut(other)
  server.fault = null
  await backOnline(other)
  await expect(notice(other)).toHaveCount(0)
  expect(server.alive.size).toBe(0)
  await expectSignedOut(page)
  await expect(notice(page)).toHaveCount(0)
})

test('người khác đăng nhập ngay: phiên mới còn nguyên khi có mạng lại', async ({
  page,
  context,
}) => {
  const server = await signedIn(page)
  const other = await context.newPage()
  await other.goto('/login')
  server.fault = 500
  await signOut(page)
  await expect(notice(page)).toBeVisible()
  await page.locator('input[type="email"]').fill('con@example.com')
  await page.locator('input[name="password"]').fill('mat-khau')
  await page.locator('form button[type="submit"]').click()
  await expect(page).toHaveURL(/\/$/)
  server.fault = null
  await backOnline(page)
  await backOnline(other)
  await page.goto('/trang-ca-nhan')
  await expect(shown(page, 'Bé An')).toBeVisible()
  expect(server.alive.has('con')).toBe(true)
  await expect(notice(page)).toHaveCount(0)
})

test('đăng nhập ở thẻ kia khi thẻ này còn đang gửi đăng xuất: phiên mới không bị xoá', async ({
  page,
  context,
}) => {
  const server = await signedIn(page)
  const other = await context.newPage()
  server.fault = 'late'
  await signOut(page)
  await other.goto('/login')
  await other.locator('input[type="email"]').fill('con@example.com')
  await other.locator('input[name="password"]').fill('mat-khau')
  await other.locator('form button[type="submit"]').click()
  await expect(other).toHaveURL(/\/$/, { timeout: 10_000 })
  expect(server.calls.indexOf('login')).toBeGreaterThan(server.calls.indexOf('logout'))
  await other.waitForTimeout(6_000)
  await other.goto('/trang-ca-nhan')
  await expect(shown(other, 'Bé An')).toBeVisible()
  expect([...server.alive]).toEqual(['con'])
})

test('không ghi được localStorage: tải lại vẫn không tự vào lại', async ({ page }) => {
  const server = await signedIn(page)
  await page.addInitScript(() => {
    localStorage.removeItem('gsa_session_present_v1')
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.goto('/trang-ca-nhan')
  await expect(shown(page, 'Mẹ Lan')).toBeVisible()
  server.fault = 500 // chỉ lời gọi đăng xuất hỏng: hỏi phiên vẫn được trả lời
  await signOut(page)
  await expectSignedOut(page)
  expect(server.alive.has('me')).toBe(true)
})

for (const [width, height] of [
  [360, 640],
  [1280, 800],
] as const)
  test(`dải ngoại tuyến không che nút Đăng xuất (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const server = await signedIn(page)
    server.fault = 'offline'
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { get: () => false })
      window.dispatchEvent(new Event('offline'))
    })
    await expect(page.getByText('Đang học offline')).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await signOut(page)
    await expect(notice(page)).toBeVisible()
  })

// Trang có khung cao cố định: dải ở đầu trang không được đẩy ô nhập xuống dưới thanh điều hướng.
const fits = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight))
    .toBeLessThanOrEqual(0)
/** Người dùng thấy và chạm được ngay, không phải cuộn cả trang. */
const reachable = (locator: Locator) =>
  expect
    .poll(() =>
      locator.evaluate((el) => {
        const { left, width, top, bottom } = el.getBoundingClientRect()
        return [top + 3, bottom - 3].every((y) =>
          el.contains(document.elementFromPoint(left + width / 2, y)),
        )
      }),
    )
    .toBe(true)

for (const [width, height] of [
  [360, 640],
  [390, 844],
] as const)
  for (const strips of ['dải đăng xuất', 'dải khách', 'cả hai dải'] as const)
    test(`Chat dùng được khi có ${strips} (${width}px)`, async ({ page }, info) => {
      await page.setViewportSize({ width, height })
      const server = await signedIn(page)
      if (strips !== 'dải đăng xuất')
        await page.evaluate(() => localStorage.setItem('dhcb_lsession_v1_e2e', '{}'))
      server.fault = strips === 'dải khách' ? null : 500
      await signOut(page)
      await page.route('**/api/agent', (route) =>
        route.fulfill({ json: { content: [{ type: 'text', text: 'Hello!' }] } }),
      )
      await page.goto('/tro-truyen')
      await expect(notice(page)).toHaveCount(strips === 'dải khách' ? 0 : 1)
      await expect(page.getByText('Bạn đang xem ở chế độ khách')).toHaveCount(
        strips === 'dải đăng xuất' ? 0 : 1,
      )
      await fits(page)
      await page.getByRole('button', { name: /Bắt đầu hội thoại/ }).click()
      await expect(page.getByText('Hello!').first()).toBeVisible()
      await fits(page)
      const input = page.locator('#message-input')
      await expect(input).toBeEnabled({ timeout: 10_000 })
      await reachable(input)
      await input.fill('hi')
      const send = page.getByRole('button', { name: /^Gửi tin nhắn/ })
      await reachable(send)
      await page.screenshot({ path: info.outputPath(`chat-${width}.png`), animations: 'disabled' })
      await send.click()
      await expect(page.getByText('Hello!')).toHaveCount(2)
    })

for (const [name, path] of [
  ['Luyện nói', '/luyen-noi'],
  ['Danh sách bài hội thoại', '/goc-hoc-tap/english/bai-hoc'],
  ['Một bài hội thoại', '/goc-hoc-tap/english/bai-hoc?lesson=1'],
  ['Câu thông dụng', '/goc-hoc-tap/english/cau-thong-dung'],
] as const)
  test(`${name}: vừa màn hình khi có dải đăng xuất`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    const server = await signedIn(page)
    server.fault = 500
    await signOut(page)
    await page.goto(path)
    await expect(notice(page)).toBeVisible()
    await expect(page.getByRole('main')).toBeVisible()
    await fits(page)
  })

test('cửa sổ kia có người mới đăng nhập: cửa sổ này thôi báo', async ({ page, context }) => {
  const server = await signedIn(page)
  const other = await context.newPage()
  await other.goto('/login')
  server.fault = 500
  await signOut(page)
  await expect(notice(page)).toBeVisible()
  await other.goto('/login')
  await other.locator('input[type="email"]').fill('con@example.com')
  await other.locator('input[name="password"]').fill('mat-khau')
  await other.locator('form button[type="submit"]').click()
  await expect(other).toHaveURL(/\/$/)
  await expect(notice(page)).toHaveCount(0)
})
