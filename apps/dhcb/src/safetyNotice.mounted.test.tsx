// safetyNotice.mounted.test.tsx — thẻ số hỗ trợ từ /api/agent phải tới được mắt người học ở mọi
// màn: trò chuyện hiện ngay dưới lời đáp, màn khác hiện ở hộp chung. Mount trang thật, giả mạng.
// Cuối file: mỗi màn gửi đúng `prompt` (nhóm tuổi, từ mục tiêu, chủ đề) — cùng bộ mount.
import { act, StrictMode, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import Challenge from './pages/subjects/english/Challenge'
import Chat from './pages/subjects/english/Chat'
import Speaking from './pages/subjects/english/Speaking'
import Writing from './pages/subjects/english/Writing'
import { ReverseInterview } from './pages/learning/practice/ReverseInterview'
import PathStageQuiz from './components/PathStageQuiz'
import { DialogueView } from './components/CefrLessonViews'
import { LessonView } from './pages/subjects/english/lessons/LessonView'
import { COLORS } from './pages/subjects/english/lessons/shared'
import { ACCENT } from './lib/cefrAccent'
import { getChallenge, saveEntry, startChallenge } from './lib/challenge'
import { ACHIEVEMENTS } from './data/achievements'
import { haptics } from './lib/haptics'
import { sound } from './lib/sound'
import { submitPathQuiz } from './lib/programmingPathQuiz'
import { startListening } from './lib/stt'
import type { User } from './types'
import SafetyNoticeHost from './components/SafetyNoticeHost'
import { SESSION_MARKER_KEY, clearStoredToken, setStoredToken } from '@core/authHeader'
import { callClaude } from './lib/ai'
import { logout } from './lib/auth'
import {
  dismissSafetyNotice,
  getSafetyNotice,
  publishSafetyNotice,
  readSafetyNotice,
} from './lib/safetyNotice'
import { addMistake, addMistakes, scheduleMistakeSync } from './lib/mistakes'
import { getChatSessions, getUsage } from './lib/storage'
import { cacheOnboarding } from './lib/onboarding'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
const edge = vi.hoisted(() => ({
  user: { id: 'u1', name: 'Fixture', plan: 'free' },
  speakBilingual: vi.fn(async () => 1),
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
  limitReached: false, // hết lượt theo bộ đếm ở máy (gói trả phí)
  stt: false, // có micro thì Luyện nói ẩn ô gõ
}))
vi.mock('./components/Layout', () => ({ default: () => null }))
vi.mock('./context/useAuth', () => ({
  useAuth: () => ({ user: edge.user, isGuest: 'isGuest' in edge.user }),
}))
vi.mock('@core/ToastProvider', () => ({
  useToast: () => edge.toast,
}))
vi.mock('@core/authHeader', async (original) => ({
  ...(await original<typeof import('@core/authHeader')>()),
  getAuthHeader: () => ({}),
}))
vi.mock('./lib/appSettings', async (original) => ({
  ...(await original<typeof import('./lib/appSettings')>()),
  hasReachedDailyLimit: () => edge.limitReached,
}))
vi.mock('./lib/tts', async (original) => ({
  ...(await original<typeof import('./lib/tts')>()),
  speakBilingual: edge.speakBilingual,
  speak: vi.fn(async () => 0), // vai AI đọc ở màn đóng vai
  stopSpeaking: vi.fn(),
  isTTSSupported: () => true,
}))
vi.mock('./lib/useCloudSync', () => ({ useCloudSync: () => {} }))
vi.mock('./lib/cloud', () => ({
  pushChatSession: vi.fn(),
  pushWritingSub: vi.fn(),
  pushSpeakingSession: vi.fn(),
  pushLearnDay: vi.fn(),
}))
vi.mock('./lib/mistakes', () => ({
  addMistake: vi.fn(),
  addMistakes: vi.fn(),
  scheduleMistakeSync: vi.fn(),
}))
vi.mock('./lib/achievements', async (original) => {
  const real = await original<typeof import('./lib/achievements')>()
  return { ...real, checkNewAchievements: () => [ACHIEVEMENTS[0]!] }
})
vi.mock('./lib/programmingPathQuiz', () => ({ submitPathQuiz: vi.fn() }))
vi.mock('./lib/stt', async (original) => ({
  ...(await original<typeof import('./lib/stt')>()),
  isSTTSupported: () => edge.stt,
  startListening: vi.fn(() => vi.fn()),
}))
vi.mock('./lib/errorTracking', () => ({ captureException: vi.fn(async () => {}) }))

const text = (t: string, extra: object = {}) =>
  Response.json({ content: [{ type: 'text', text: t }], ...extra })
const CONCERN = { safety: buildSafetyNotice('concern', 'self_harm') }
const IMMINENT = { safety: buildSafetyNotice('imminent', 'abuse') }

let root: Root
let box: HTMLDivElement
const CHAT = { id: 'chat', dir: 'A', level: 'beginner', situation: 'free' } as const
const agent = vi.fn<(body?: unknown) => Promise<Response>>()
let scrolled: { card: boolean; how: unknown }[]
const CARD_TOP = { card: true, how: { block: 'start', behavior: 'smooth' } }
const imminentRejection = () =>
  Response.json({ error: { message: 'Hãy gọi 111' }, ...IMMINENT }, { status: 422 })
const SCORES = JSON.stringify({
  scores: { fluency: 5, lexical: 5, grammar: 5, pronunciation: 5, overall: 5 },
  errors: [],
  strengths: [],
  suggestions: [],
})

/** Hết lượt ở câu có dấu hiệu khủng hoảng. */
const limited = () =>
  Response.json({ error: { message: 'Bạn đã dùng hết lượt.' }, ...CONCERN }, { status: 429 })

async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}
async function mount(node: ReactNode, url = '/') {
  act(() => root.render(<MemoryRouter initialEntries={[url]}>{node}</MemoryRouter>))
  await settle()
}
async function clickButton(match: RegExp) {
  const button = [...box.querySelectorAll('button')].find((b) =>
    match.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
  )
  if (!button) throw new Error(`Không thấy nút ${match}`)
  act(() => button.click())
  await settle()
}
function fill(selector: string, value: string) {
  const input = box.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function typeAndSend(selector: string, value: string, send: RegExp) {
  fill(selector, value)
  await clickButton(send)
}
/** Lượt gọi AI treo cho tới khi test trả lời: để làm việc khác trong lúc chờ. */
function pendingAgent() {
  let answer!: (r: Response) => void
  agent.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
  return async (r: Response) => {
    answer(r)
    await settle()
  }
}
/** Chờ hết khoảng nghỉ giữa hai lượt (useApiThrottle). */
async function waitThrottle() {
  for (let i = 0; i < 6; i++) await act(async () => vi.advanceTimersByTime(1000))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  localStorage.clear()
  window.history.replaceState(null, '', '/') // màn kết phiên giữ `?xong=1` trong URL
  vi.clearAllMocks()
  agent.mockReset()
  edge.user.plan = 'free'
  edge.user.id = 'u1'
  edge.limitReached = false
  edge.stt = false
  vi.stubGlobal('fetch', (url: string, init?: { body?: string }) =>
    url === '/api/agent' ? agent(JSON.parse(init!.body!)) : Promise.resolve(Response.json({})),
  )
  scrolled = []
  vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (
    this: HTMLElement,
    how,
  ) {
    const card = this.parentElement!.querySelector('[data-support-card]')
    scrolled.push({ card: !!card && this.contains(card), how })
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  box = document.createElement('div')
  document.body.appendChild(box)
  root = createRoot(box)
})
afterEach(() => {
  act(() => root.unmount())
  act(() => dismissSafetyNotice())
  box.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('callClaude + SafetyNoticeHost', () => {
  const dialog = () => document.body.querySelector('dialog[open]')

  it('màn không tự hiện thẻ → hộp chung hiện số gọi được, đóng được', async () => {
    await mount(<SafetyNoticeHost />)
    expect(dialog()).toBeNull()
    agent.mockResolvedValue(text('{"ok":1}', CONCERN))
    await act(async () => expect(await callClaude([], CHAT)).toBe('{"ok":1}'))
    expect(dialog()?.querySelector('a[href="tel:111"]')).not.toBeNull()
    act(() => dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Đóng"]')!.click())
    expect(dialog()).toBeNull()
  })

  it('bài không chấm được (422): lỗi mang nguyên lời của server và thẻ vẫn hiện', async () => {
    await mount(<SafetyNoticeHost />)
    agent.mockResolvedValue(
      Response.json({ error: { message: 'Hãy gọi 111' }, ...IMMINENT }, { status: 422 }),
    )
    await act(async () => {
      await expect(callClaude([], { id: 'writing_eval', dir: 'A' })).rejects.toThrow('Hãy gọi 111')
    })
    expect(dialog()?.textContent).toContain('Hãy gọi một người thật ngay bây giờ')
  })

  it('màn tự hiện thẻ (onSafety) thì hộp chung im; phản hồi thường không có thẻ', async () => {
    const onSafety = vi.fn()
    agent.mockResolvedValueOnce(text('a', CONCERN)).mockResolvedValueOnce(text('b'))
    const ask = () => callClaude([], CHAT, { onSafety })
    await ask()
    await ask()
    expect(onSafety).toHaveBeenCalledTimes(1)
    expect(getSafetyNotice()).toBeNull()
  })

  it('mở ở lớp trên cùng của trình duyệt, Escape đóng được, tiêu điểm về chỗ cũ', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    await mount(
      <>
        <button>chỗ cũ</button>
        <SafetyNoticeHost />
      </>,
    )
    const before = box.querySelector('button')!
    before.focus()
    agent.mockResolvedValue(text('a', CONCERN))
    await act(async () => void (await callClaude([], CHAT)))
    expect(showModal).toHaveBeenCalledTimes(1)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Đóng')
    // Một vai trò hộp thoại, tên lấy từ tiêu đề.
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0)
    expect(document.getElementById(dialog()!.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Hỗ trợ khẩn cấp',
    )
    const cancel = new Event('cancel', { cancelable: true })
    act(() => void dialog()!.dispatchEvent(cancel))
    expect(cancel.defaultPrevented).toBe(true)
    expect(getSafetyNotice()).toBeNull()
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(before)
  })

  it('màn tự hiện thẻ nhưng đang bị hộp thoại khác che → hiện cả ở hộp chung', async () => {
    const other = document.createElement('dialog')
    document.body.appendChild(other)
    const onSafety = vi.fn()
    agent.mockImplementation(async () => text('a', CONCERN))
    const ask = () => callClaude([], CHAT, { onSafety })
    await ask()
    expect(getSafetyNotice()).toBeNull() // hộp có sẵn trong trang nhưng đang đóng
    other.showModal()
    await ask()
    other.remove()
    expect(onSafety).toHaveBeenCalledTimes(2)
    expect(getSafetyNotice()?.level).toBe('concern')
  })

  it.each([
    null,
    {},
    { safety: 'x' },
    { safety: { level: 'none', resources: [{ phone: '1', name: 'a' }] } },
    { safety: { level: 'concern', resources: [] } },
    { safety: { level: 'concern', resources: [null] } },
  ])('sai khuôn %j → không có thẻ, không vỡ', (body) => {
    expect(readSafetyNotice(body)).toBeNull()
  })
})

const cards = () => document.querySelectorAll('[data-support-card]').length
/** Thẻ trình duyệt khác vừa đăng xuất: cờ phiên biến mất rồi trình duyệt báo sự kiện. */
const logoutInOtherTab = () =>
  act(() => {
    localStorage.removeItem(SESSION_MARKER_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_MARKER_KEY, newValue: null }))
  })

describe('hộp chung nhận nhiều thẻ', () => {
  const { safety: concern } = CONCERN
  const { safety: imminent } = IMMINENT
  it('đang có thẻ nguy cấp chưa đóng thì thẻ nhẹ hơn không thay được; ngược lại thì thay', () => {
    publishSafetyNotice(concern)
    publishSafetyNotice(imminent)
    publishSafetyNotice(concern)
    expect(getSafetyNotice()).toBe(imminent)
    act(() => dismissSafetyNotice())
    publishSafetyNotice(concern)
    expect(getSafetyNotice()).toBe(concern)
  })
  it('cùng mức thì thẻ mới thay thẻ cũ', () => {
    const newer = buildSafetyNotice('imminent', 'self_harm')
    publishSafetyNotice(imminent)
    publishSafetyNotice(newer)
    expect(getSafetyNotice()).toBe(newer)
  })
})

describe('thẻ gắn với phiên lúc gửi', () => {
  const ways = [
    ['đăng xuất xong', () => act(() => clearStoredToken())],
    ['đăng nhập tài khoản khác', () => act(() => setStoredToken())],
    ['thẻ trình duyệt khác đăng xuất', logoutInOtherTab],
    [
      'vừa bấm Đăng xuất, máy chủ chưa trả lời',
      async () => {
        vi.stubGlobal('fetch', () => new Promise(() => {}))
        act(() => void logout())
      },
    ],
  ] as const
  const open = () => mount(<SafetyNoticeHost />)

  it.each(ways)('%s: hộp thẻ đang mở được gỡ', async (_label, change) => {
    setStoredToken()
    await open()
    agent.mockResolvedValueOnce(text('x', CONCERN))
    await act(async () => void (await callClaude([], 's')))
    expect(cards()).toBe(1)
    await change()
    expect(cards()).toBe(0)
    expect(getSafetyNotice()).toBeNull()
  })

  it.each(ways)('%s: thẻ về sau không hiện ở đâu cả', async (_label, change) => {
    setStoredToken()
    await open()
    for (const onSafety of [undefined, vi.fn()]) {
      const answer = pendingAgent()
      const result = callClaude([], 's', 1024, 'chat', undefined, undefined, { onSafety }).catch(
        (e: Error) => e.name,
      )
      await settle()
      await change()
      await answer(text('x', CONCERN))
      expect(await result).toBe('AbortError')
      expect(getSafetyNotice()).toBeNull()
      if (onSafety) expect(onSafety).not.toHaveBeenCalled()
      vi.stubGlobal('fetch', () => agent())
    }
  })

  it('khách chưa đăng nhập vẫn thấy thẻ của lượt mình', async () => {
    await open()
    agent.mockResolvedValueOnce(text('x', CONCERN))
    await act(async () => void (await callClaude([], 's')))
    expect(cards()).toBe(1)
  })
})

describe('Chat', () => {
  async function open() {
    agent.mockResolvedValueOnce(text('Hi!'))
    await mount(<Chat />)
    await clickButton(/^Bắt đầu hội thoại/)
    await waitThrottle()
  }
  const say = () => typeAndSend('#message-input', 'câu của em', /^Gửi tin nhắn/)
  async function openAndSay(reply: Response) {
    await open()
    agent.mockResolvedValueOnce(reply)
    await say()
  }

  it.each([
    ['rời trang', () => mount(<p>trang khác</p>)],
    ['bấm Hội thoại mới', () => clickButton(/^Hội thoại mới/)],
  ])('%s trong lúc chờ → thẻ vào hộp chung, không mất', async (_label, leave) => {
    await open()
    const answer = pendingAgent()
    await say()
    await leave()
    expect(getSafetyNotice()).toBeNull()
    await answer(Response.json({ error: { message: 'AI đang bận' }, ...CONCERN }, { status: 502 }))
    expect(getSafetyNotice()?.level).toBe('concern')
  })

  it('concern: thẻ nằm dưới lời đáp, câu không vào sổ lỗi, thẻ không vào lịch sử', async () => {
    await openAndSay(text('Mình nghe đây.\n✅ Nhận xét: thiếu mạo từ', CONCERN))
    const html = box.textContent!
    expect(html.indexOf('Bạn không đơn độc')).toBeGreaterThan(html.indexOf('Mình nghe đây.'))
    expect(getSafetyNotice()).toBeNull()
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(addMistake).not.toHaveBeenCalled()
    expect(getUsage('u1').chatCount).toBe(2)
    expect(JSON.stringify(getChatSessions('u1'))).not.toContain('resources')
  })

  it('imminent: hiện câu cố định + thẻ, không đếm lượt ở máy', async () => {
    await openAndSay(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(box.textContent).toContain('Mình đang ở đây với bạn.')
    expect(box.textContent).toContain('Hãy gọi một người thật ngay bây giờ')
    expect(getUsage('u1').chatCount).toBe(1)
  })

  it('AI hỏng nhưng server vẫn gửi thẻ → thẻ dưới câu của người học', async () => {
    await openAndSay(
      Response.json({ error: { message: 'AI đang bận' }, ...CONCERN }, { status: 502 }),
    )
    expect(box.textContent).toContain('Bạn không đơn độc')
  })

  it('lượt có thẻ thì cuộn tới đầu thẻ; câu thường sau đó lại cuộn xuống cuối', async () => {
    await openAndSay(text('Mình nghe đây.', CONCERN))
    expect(scrolled.at(-1)).toEqual(CARD_TOP)
    await waitThrottle()
    agent.mockResolvedValueOnce(text('Great.'))
    await say()
    expect(scrolled.at(-1)?.card).toBe(false)
  })

  it('ô nhập nhận tiêu điểm muộn (bàn phím vừa mở) cũng không kéo khỏi thẻ', async () => {
    await openAndSay(text('Mình nghe đây.', CONCERN))
    act(() => box.querySelector<HTMLInputElement>('#message-input')!.focus())
    act(() =>
      box
        .querySelector('#message-input')!
        .dispatchEvent(new FocusEvent('focusin', { bubbles: true })),
    )
    const before = scrolled.length
    await act(async () => vi.advanceTimersByTime(400))
    expect(scrolled.length).toBeGreaterThan(before)
    expect(scrolled.at(-1)).toEqual(CARD_TOP)
  })

  it('giảm chuyển động: nhảy thẳng tới thẻ, không trượt', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query.includes('reduced-motion'),
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList,
    )
    await openAndSay(text('Mình nghe đây.', CONCERN))
    expect(scrolled.at(-1)).toEqual({ card: true, how: { block: 'start', behavior: 'auto' } })
  })

  it('lượt có thẻ mà AI hỏng: lỗi ở trong trang và ở thông báo nổi (thẻ đẩy lỗi khỏi màn nhỏ)', async () => {
    await openAndSay(
      Response.json({ error: { message: 'AI đang bận' }, ...CONCERN }, { status: 502 }),
    )
    expect(box.textContent).toContain('AI đang bận')
    expect(edge.toast.error).toHaveBeenCalledWith('AI đang bận')
    expect(scrolled.at(-1)).toEqual(CARD_TOP)
  })

  it('lượt sau cũng hỏng mà không có thẻ: thẻ ở lại dưới câu của nó, trang cuộn tới lỗi mới', async () => {
    await openAndSay(
      Response.json({ error: { message: 'AI đang bận' }, ...CONCERN }, { status: 502 }),
    )
    agent.mockResolvedValueOnce(
      Response.json({ error: { message: 'Máy chủ nghỉ' } }, { status: 502 }),
    )
    await typeAndSend('#message-input', 'câu thường', /^Gửi tin nhắn/)
    const html = box.textContent!
    expect(html.indexOf('Bạn không đơn độc')).toBeLessThan(html.indexOf('câu thường'))
    expect(html.indexOf('câu thường')).toBeLessThan(html.indexOf('Máy chủ nghỉ'))
    expect(html).not.toContain('AI đang bận')
    expect(scrolled.at(-1)?.card).toBe(false)
  })

  describe('Thử lại sau lượt có thẻ mà AI hỏng', () => {
    const failed = () =>
      Response.json({ error: { message: 'AI đang bận' }, ...CONCERN }, { status: 502 })

    it('thẻ còn trong lúc chờ và cả khi mất mạng; câu không nhân đôi', async () => {
      await openAndSay(failed())
      await waitThrottle()
      let drop!: (e: Error) => void
      agent.mockImplementationOnce(() => new Promise((_, reject) => (drop = reject)))
      await clickButton(/^Thử lại/)
      expect(cards()).toBe(1)
      // Gửi lại y nguyên: cùng mã chế độ, tham số và hội thoại.
      expect(agent.mock.calls.at(-1)).toEqual(agent.mock.calls.at(-2))
      drop(new TypeError('Failed to fetch'))
      await settle()
      expect(cards()).toBe(1)
      expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
      expect(box.textContent!.split('câu của em')).toHaveLength(2)
      expect(getChatSessions('u1')[0]!.messages).toHaveLength(2)
    })

    it('lần sau thành công mà không kèm thẻ: thẻ cũ ở dưới lời đáp, câu không vào sổ lỗi', async () => {
      await openAndSay(failed())
      await waitThrottle()
      agent.mockResolvedValueOnce(text('Mình nghe đây.\n✅ Nhận xét: thiếu mạo từ'))
      await clickButton(/^Thử lại/)
      const html = box.textContent!
      expect(cards()).toBe(1)
      expect(html.indexOf('Bạn không đơn độc')).toBeGreaterThan(html.indexOf('Mình nghe đây.'))
      expect(addMistake).not.toHaveBeenCalled()
      expect(getUsage('u1').chatCount).toBe(2)
    })

    it('đã hết lượt trong ngày: câu, thẻ và báo hết lượt đều có', async () => {
      await openAndSay(failed())
      await waitThrottle()
      agent.mockResolvedValueOnce(
        Response.json({ error: { message: 'Bạn đã dùng hết lượt.' } }, { status: 429 }),
      )
      await clickButton(/^Thử lại/)
      expect(cards()).toBe(1)
      expect(box.textContent).toContain('câu của em')
      expect(box.textContent).toContain('Bạn đã dùng hết lượt.')
    })

    it('câu thường: gửi lại thành công thì nhận xét vẫn vào sổ lỗi', async () => {
      await openAndSay(Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }))
      await waitThrottle()
      agent.mockResolvedValueOnce(text('Great.\n✅ Nhận xét: thiếu mạo từ'))
      await clickButton(/^Thử lại/)
      expect(addMistake).toHaveBeenCalledTimes(1)
    })
  })

  it('gói trả phí hết lượt theo bộ đếm ở máy: câu vẫn tới máy chủ, thẻ và báo hết lượt đều hiện', async () => {
    await open()
    edge.user.plan = 'vip'
    edge.limitReached = true
    agent.mockResolvedValueOnce(limited())
    await say()
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(box.textContent).toContain('Bạn đã dùng hết lượt.')
  })

  const LIMIT = 'Bạn đã dùng hết lượt hôm nay. Thử lại vào ngày mai nhé.'
  it('máy chủ báo hết lượt: hiện đúng lý do, không nói lỗi kết nối, không mời thử lại', async () => {
    await openAndSay(Response.json({ error: { message: LIMIT } }, { status: 429 }))
    expect(box.querySelector('[role="alert"]')?.textContent).toBe(LIMIT)
    expect(box.textContent).not.toContain('Không tải được dữ liệu')
    expect(box.textContent).not.toContain('lỗi kết nối')
    expect([...box.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('Thử lại')
    await waitThrottle()
    expect(box.querySelector<HTMLInputElement>('#message-input')!.disabled).toBe(false)
  })

  it('đăng xuất ở nơi khác: thẻ và cả hội thoại của người trước biến mất', async () => {
    setStoredToken()
    await openAndSay(text('Mình nghe đây.', CONCERN))
    expect(cards()).toBe(1)
    logoutInOtherTab()
    expect(cards()).toBe(0)
    edge.user.id = 'khach'
    await mount(<Chat />)
    edge.user.id = 'u1'
    expect(box.textContent).not.toContain('câu của em')
  })

  it('lời đáp kèm thẻ về sau khi đăng xuất: câu không vào sổ lỗi', async () => {
    setStoredToken()
    await open()
    const answer = pendingAgent()
    await say()
    act(() => clearStoredToken())
    await answer(text('Great.\n✅ Nhận xét: thiếu mạo từ', CONCERN))
    expect(cards()).toBe(0)
    expect(addMistake).not.toHaveBeenCalled()
  })

  it.each([
    ['bắt đầu', false],
    ['gửi câu', true],
  ])('%s hỏng sau khi đã mở hội thoại khác: lỗi không chen vào đó', async (_label, sending) => {
    await open()
    await clickButton(/^Hội thoại mới/)
    if (sending) {
      agent.mockResolvedValueOnce(text('Hi again!'))
      await clickButton(/^Bắt đầu hội thoại/)
      await waitThrottle()
    }
    const answer = pendingAgent()
    if (sending) {
      await say()
      await clickButton(/^Hội thoại mới/)
    } else await clickButton(/^Bắt đầu hội thoại/)
    const old = [...box.querySelectorAll('button')].filter((b) => /tin nhắn/.test(b.textContent!))
    act(() => old.at(-1)!.click())
    expect(box.textContent).not.toContain('Hi again!')
    await answer(Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }))
    expect(box.querySelector('#message-input')).not.toBeNull()
    expect(box.querySelector('[role="alert"]')).toBeNull()
    expect(edge.toast.error).toHaveBeenCalledWith('AI đang bận')
  })

  it('chấm điểm hỏng: báo lỗi nhưng không mời thử lại, hội thoại còn nguyên', async () => {
    await openToGrade()
    const before = getChatSessions('u1')[0]!.messages.length
    agent.mockResolvedValueOnce(
      Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }),
    )
    await clickButton(/^Kết thúc & chấm điểm/)
    expect(box.querySelector('[role="alert"]')?.textContent).toContain('AI đang bận')
    expect([...box.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('Thử lại')
    expect(getChatSessions('u1')[0]!.messages).toHaveLength(before)
  })

  it('lỗi khác thì vẫn có nút Thử lại như cũ', async () => {
    await openAndSay(Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }))
    expect(box.querySelector('[role="alert"]')?.textContent).toContain('AI đang bận')
    await clickButton(/^Thử lại/)
  })

  const openOld = () => clickButton(/tin nhắn/)
  it('hết lượt theo bộ đếm ở máy lúc bắt đầu: mở hội thoại cũ vẫn gõ và gửi được', async () => {
    await open()
    await clickButton(/^Hội thoại mới/)
    edge.user.plan = 'vip'
    edge.limitReached = true
    agent.mockClear()
    await clickButton(/^Bắt đầu hội thoại/)
    expect(box.textContent).toContain('Bạn đã dùng hết lượt hôm nay.')
    expect(agent).not.toHaveBeenCalled()
    await openOld()
    expect(box.textContent).not.toContain('Bạn đã dùng hết lượt hôm nay.')
    agent.mockResolvedValueOnce(limited())
    await say()
    expect(agent).toHaveBeenCalledTimes(1)
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
  })

  it('lỗi lúc bắt đầu không theo vào hội thoại cũ', async () => {
    await open()
    await clickButton(/^Hội thoại mới/)
    agent.mockResolvedValueOnce(
      Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }),
    )
    await clickButton(/^Bắt đầu hội thoại/)
    expect(box.textContent).toContain('AI đang bận')
    await openOld()
    expect(box.textContent).toContain('Hi!')
    expect(box.textContent).not.toContain('AI đang bận')
  })

  async function openToGrade() {
    await open()
    for (let i = 0; i < 3; i++) {
      agent.mockResolvedValueOnce(text('Great.'))
      await say()
      await waitThrottle()
    }
    agent.mockClear()
  }

  it('chấm cuối phiên ở mức nguy cấp: câu cố định trong trang, không có thông báo nổi', async () => {
    await openToGrade()
    agent.mockResolvedValueOnce(imminentRejection())
    await clickButton(/^Kết thúc & chấm điểm/)
    expect(getSafetyNotice()?.level).toBe('imminent')
    expect(box.textContent).toContain('Hãy gọi 111')
    expect(edge.toast.error).not.toHaveBeenCalled()
  })

  it('chấm lỗi thường: vẫn có thông báo nổi như cũ', async () => {
    await openToGrade()
    agent.mockResolvedValueOnce(
      Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }),
    )
    await clickButton(/^Kết thúc & chấm điểm/)
    expect(edge.toast.error).toHaveBeenCalledWith('AI đang bận')
  })

  it('đang chấm thì không gửi được câu mới bằng mọi nút; chấm xong gửi lại được', async () => {
    await openToGrade()
    fill('#message-input', 'câu gõ dở')
    const answer = pendingAgent()
    await clickButton(/^Kết thúc & chấm điểm/)
    const input = box.querySelector<HTMLInputElement>('#message-input')!
    expect(input.disabled).toBe(true)
    await clickButton(/^Gửi tin nhắn/)
    await clickButton(/^AI phản hồi/)
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(agent).toHaveBeenCalledTimes(1)
    await answer(text('hỏng'))
    await waitThrottle()
    expect(box.querySelector<HTMLInputElement>('#message-input')!.disabled).toBe(false)
  })

  it('mở hội thoại mới trong lúc chấm: phiên mới gõ được, điểm phiên cũ không chen vào', async () => {
    await openToGrade()
    const answer = pendingAgent()
    await clickButton(/^Kết thúc & chấm điểm/)
    await clickButton(/^Hội thoại mới/)
    agent.mockResolvedValueOnce(text('Hi again!'))
    await clickButton(/^Bắt đầu hội thoại/)
    await waitThrottle()
    expect(box.querySelector<HTMLInputElement>('#message-input')!.disabled).toBe(false)
    await answer(text(SCORES))
    expect(box.textContent).toContain('Hi again!')
    expect(box.querySelector('#message-input')).not.toBeNull()
  })

  it('câu thường: không thẻ, nhận xét vẫn vào sổ lỗi như cũ', async () => {
    await openAndSay(text('Great.\n✅ Nhận xét: thiếu mạo từ'))
    expect(box.querySelector('a[href="tel:111"]')).toBeNull()
    expect(addMistake).toHaveBeenCalledTimes(1)
  })
})

describe('Speaking', () => {
  async function open() {
    agent.mockResolvedValueOnce(text('{"speech":"Hi!","feedback":"","corrected":""}'))
    await mount(<Speaking />)
    await clickButton(/^Bắt đầu luyện nói/)
    await waitThrottle()
    edge.speakBilingual.mockClear()
  }
  const say = () => typeAndSend('main input[inputmode="text"]', 'câu của em', /^(Gửi|Send)/)
  async function openAndSay(reply: Response) {
    await open()
    agent.mockResolvedValueOnce(reply)
    await say()
  }

  it('rời trang trong lúc chờ → thẻ vào hộp chung, không mất', async () => {
    await open()
    const answer = pendingAgent()
    await say()
    await mount(<p>trang khác</p>)
    await answer(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(getSafetyNotice()?.level).toBe('imminent')
  })

  describe('phiên đổi khi thẻ đang ở trong phòng nói', () => {
    const cards = () => document.querySelectorAll('[data-support-card]').length
    const render = () =>
      mount(
        <>
          <Speaking />
          <SafetyNoticeHost />
        </>,
      )
    /** Phòng nói có một thẻ; `user` là người đang dùng. */
    async function roomWithCard(user: typeof edge.user) {
      edge.user = user
      await render()
      agent.mockResolvedValueOnce(text('{"speech":"Hi there","feedback":"","corrected":""}'))
      await clickButton(/Bắt đầu luyện nói/)
      await waitThrottle()
      agent.mockResolvedValueOnce(text('{"speech":"Mình nghe đây"}', CONCERN))
      await typeAndSend('input[inputmode="text"]', 'câu của em', /Gửi tin nhắn/)
      expect(cards()).toBe(1)
      expect(getSafetyNotice()).toBeNull()
    }
    const GUEST = { id: 'guest_1', name: 'Khách', plan: 'free', isGuest: true }
    const AN = { id: 'u1', name: 'An', plan: 'free' }
    const BINH = { id: 'u2', name: 'Bình', plan: 'free' }
    /** Đăng nhập ở thẻ trình duyệt khác: dấu phiên đổi trước, người dùng đổi sau. */
    async function signInElsewhere(user: typeof edge.user) {
      const oldValue = localStorage.getItem(SESSION_MARKER_KEY)
      const newValue = `session:${user.id}`
      localStorage.setItem(SESSION_MARKER_KEY, newValue)
      act(
        () =>
          void window.dispatchEvent(
            new StorageEvent('storage', { key: SESSION_MARKER_KEY, oldValue, newValue }),
          ),
      )
      await render()
      edge.user = user
      await render()
    }
    afterEach(() => {
      edge.user = { id: 'u1', name: 'Fixture', plan: 'free' }
    })

    it('khách đăng nhập: vẫn là người đó, thẻ chuyển sang hộp chung', async () => {
      await roomWithCard(GUEST)
      await signInElsewhere(AN)
      expect(cards()).toBe(1)
      expect(document.querySelector('dialog [data-support-card]')).not.toBeNull()
      // Đóng rồi thì không bật lại.
      act(() => dismissSafetyNotice())
      await render()
      expect(cards()).toBe(0)
    })

    it('khách đăng nhập, rồi tài khoản đó rời đi: thẻ mất', async () => {
      await roomWithCard(GUEST)
      await signInElsewhere(AN)
      await signInElsewhere(BINH)
      expect(cards()).toBe(0)
      expect(getSafetyNotice()).toBeNull()
    })

    it('khách đăng nhập rồi bị thay ngay trước khi màn kịp vẽ: người sau không thấy thẻ', async () => {
      await roomWithCard(GUEST)
      setStoredToken()
      setStoredToken()
      edge.user = BINH
      await render()
      expect(cards()).toBe(0)
    })

    it.each([
      ['đăng xuất', GUEST],
      ['bị thay', BINH],
    ])('tài khoản %s: phòng và thẻ đều mất', async (how, next) => {
      localStorage.setItem(SESSION_MARKER_KEY, 'session:u1')
      await roomWithCard(AN)
      if (how === 'bị thay') await signInElsewhere(next)
      else act(() => clearStoredToken())
      edge.user = next
      await render()
      expect(cards()).toBe(0)
      expect(getSafetyNotice()).toBeNull()
      expect(box.textContent).not.toContain('Mình nghe đây')
    })

    it('người khác vào mà dấu phiên không đổi (cookie của tên miền con khác): thẻ mất', async () => {
      localStorage.setItem(SESSION_MARKER_KEY, 'session:u1')
      await roomWithCard(AN)
      edge.user = BINH
      await render()
      expect(cards()).toBe(0)
      expect(getSafetyNotice()).toBeNull()
    })

    it('khách đã sang phòng mới rồi mới đăng nhập: thẻ của phòng cũ không bật lại', async () => {
      await roomWithCard(GUEST)
      await clickButton(/Phòng mới/)
      expect(cards()).toBe(0)
      await signInElsewhere(AN)
      expect(cards()).toBe(0)
    })
  })

  it('imminent là chữ thường, không phải JSON: hiện nguyên văn + thẻ, không tự đọc to', async () => {
    await openAndSay(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(box.textContent).toContain('Mình đang ở đây với bạn.')
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(getSafetyNotice()).toBeNull()
    expect(edge.speakBilingual).not.toHaveBeenCalled()
    expect(getUsage('u1').speakingCount).toBe(1)
  })

  it('gói trả phí hết lượt: câu vẫn tới máy chủ, thẻ và báo hết lượt đều hiện', async () => {
    await open()
    edge.user.plan = 'vip'
    edge.limitReached = true
    agent.mockResolvedValueOnce(limited())
    await say()
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(box.textContent).toContain('Bạn đã dùng hết lượt.')
    expect(edge.toast.error).toHaveBeenCalledWith('Bạn đã dùng hết lượt.')
  })

  it('hết lượt theo bộ đếm ở máy lúc bắt đầu, sang ngày có lượt lại: phiên mới gõ được', async () => {
    await mount(<Speaking />)
    edge.user.plan = 'vip'
    edge.limitReached = true
    await clickButton(/^Bắt đầu luyện nói/)
    expect(box.textContent).toContain('Bạn đã dùng hết lượt hôm nay.')
    edge.limitReached = false
    agent.mockResolvedValueOnce(text('{"speech":"Hi!","feedback":"","corrected":""}'))
    await clickButton(/^Bắt đầu luyện nói/)
    await waitThrottle()
    expect(box.querySelector<HTMLInputElement>('#speaking-input')!.disabled).toBe(false)
    expect(box.textContent).not.toContain('Bạn đã dùng hết lượt hôm nay.')
  })

  it('hết lượt theo bộ đếm ở máy lúc bấm micro: báo trong trang, không khoá nút nào', async () => {
    edge.stt = true
    await open()
    edge.user.plan = 'vip'
    edge.limitReached = true
    await clickButton(/^Bắt đầu ghi âm/)
    expect(box.textContent).toContain('Bạn đã dùng hết lượt hôm nay.')
    expect(startListening).not.toHaveBeenCalled()
    edge.limitReached = false
    await clickButton(/^Bắt đầu ghi âm/)
    expect(startListening).toHaveBeenCalledTimes(1)
    expect(box.textContent).not.toContain('Bạn đã dùng hết lượt hôm nay.')
  })

  it('concern: dù AI có sửa lỗi, câu cũng không vào sổ lỗi', async () => {
    await openAndSay(text('{"speech":"Mình nghe đây.","feedback":"x","corrected":"y"}', CONCERN))
    expect(box.textContent).toContain('Bạn không đơn độc')
    expect(addMistake).not.toHaveBeenCalled()
  })

  it('lượt có thẻ thì cuộn tới đầu thẻ, câu thường cuộn xuống cuối', async () => {
    await openAndSay(text('{"speech":"Mình nghe đây."}', CONCERN))
    expect(scrolled.at(-1)).toEqual(CARD_TOP)
    await waitThrottle()
    agent.mockResolvedValueOnce(text('{"speech":"Nice."}'))
    await say()
    expect(scrolled.at(-1)?.card).toBe(false)
  })

  it('chấm cuối phiên ở mức nguy cấp: câu cố định trong trang, không có thông báo nổi', async () => {
    await open()
    for (let i = 0; i < 3; i++) {
      agent.mockResolvedValueOnce(text('{"speech":"Nice."}'))
      await say()
      await waitThrottle()
    }
    agent.mockResolvedValueOnce(imminentRejection())
    await clickButton(/^Kết thúc & chấm điểm/)
    expect(getSafetyNotice()?.level).toBe('imminent')
    expect(box.textContent).toContain('Hãy gọi 111')
    expect(edge.toast.error).not.toHaveBeenCalled()
  })

  it('câu thường: vẫn đọc to và ghi sổ lỗi như cũ', async () => {
    await openAndSay(text('{"speech":"Nice.","feedback":"x","corrected":"y"}'))
    expect(edge.speakBilingual).toHaveBeenCalledTimes(1)
    expect(addMistake).toHaveBeenCalledTimes(1)
    expect(box.querySelector('a[href="tel:111"]')).toBeNull()
  })
})

describe('Luyện viết', () => {
  const RESULT = JSON.stringify({
    scores: { task_response: 5, coherence: 5, lexical: 5, grammar: 5, overall: 5 },
    errors: [{ original: 'câu của em', corrected: 'my sentence', explanation: 'x' }],
    suggestions: [],
    sample: 's',
    encouragement: 'e',
  })
  async function submitEssay(reply: Response) {
    await mount(
      <>
        <Writing />
        <SafetyNoticeHost />
      </>,
    )
    fill('#prompt-input', 'Đề bài')
    agent.mockResolvedValueOnce(reply)
    await typeAndSend('#essay-input', 'I like my school. '.repeat(10), /^Chấm bài ngay/)
  }

  it('concern: vẫn có điểm, thẻ ở hộp chung, câu không vào sổ lỗi và không đồng bộ', async () => {
    await submitEssay(text(RESULT, CONCERN))
    expect(box.textContent).toContain('my sentence')
    expect(document.body.querySelector('dialog[open] a[href="tel:111"]')).not.toBeNull()
    expect(addMistakes).not.toHaveBeenCalled()
    expect(scheduleMistakeSync).not.toHaveBeenCalled()
    expect(edge.toast.success).not.toHaveBeenCalled()
  })

  it('nguy cấp: câu cố định trong trang, không có thông báo nổi', async () => {
    await submitEssay(imminentRejection())
    expect(box.textContent).toContain('Hãy gọi 111')
    expect(getSafetyNotice()?.level).toBe('imminent')
    expect(edge.toast.error).not.toHaveBeenCalled()
  })

  it('gói trả phí hết lượt: bài vẫn tới máy chủ, có thẻ và báo hết lượt', async () => {
    edge.user.plan = 'vip'
    edge.limitReached = true
    await submitEssay(limited())
    expect(getSafetyNotice()?.level).toBe('concern')
    expect(box.textContent).toContain('Bạn đã dùng hết lượt.')
  })

  it('bài thường: không thẻ, lỗi vẫn vào sổ như cũ', async () => {
    await submitEssay(text(RESULT))
    expect(getSafetyNotice()).toBeNull()
    expect(addMistakes).toHaveBeenCalledTimes(1)
    expect(scheduleMistakeSync).toHaveBeenCalledTimes(1)
    expect(edge.toast.success).toHaveBeenCalled()
  })
})

describe('Thử thách 1 phút', () => {
  const FEEDBACK = JSON.stringify({ praise: 'Bạn kể rất rõ.', corrections: [], upgrade: 'x' })
  const saved = () => Object.values(getChallenge('u1')!.entries)
  const dialogs = () =>
    [...document.body.querySelectorAll('dialog[open], [role="dialog"]')].map(
      (d) => document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent,
    )
  async function submitTyped(reply: Response) {
    vi.spyOn(sound, 'milestone')
    vi.spyOn(haptics, 'success')
    startChallenge('u1')
    await mount(
      <>
        <Challenge />
        <SafetyNoticeHost />
      </>,
    )
    await clickButton(/^Bắt đầu quay challenge/)
    agent.mockResolvedValueOnce(reply)
    await typeAndSend('textarea', 'câu của em', /^Nộp challenge/)
  }

  it('concern: chỉ có thẻ hỗ trợ, không ăn mừng, không huy hiệu; bài vẫn lưu', async () => {
    await submitTyped(text(FEEDBACK, CONCERN))
    expect(dialogs()).toEqual(['Hỗ trợ khẩn cấp'])
    expect(sound.milestone).not.toHaveBeenCalled()
    expect(haptics.success).not.toHaveBeenCalled()
    expect(edge.toast.success).not.toHaveBeenCalled()
    expect(saved()).toHaveLength(1)
    expect(saved()[0]).toMatchObject({ transcript: 'câu của em', feedback: FEEDBACK })
    expect(box.textContent).toContain('Bạn kể rất rõ.')
  })

  it('nguy cấp: câu cố định trong trang, bài gõ còn nguyên, không có thông báo nổi', async () => {
    await submitTyped(imminentRejection())
    expect(dialogs()).toEqual(['Hỗ trợ khẩn cấp'])
    expect(box.textContent).toContain('Hãy gọi 111')
    expect(box.querySelector('textarea')!.value).toBe('câu của em')
    expect(edge.toast.error).not.toHaveBeenCalled()
    expect(saved()).toHaveLength(0)
  })

  it('gói trả phí hết lượt: bài vẫn tới máy chủ, có thẻ và báo hết lượt', async () => {
    edge.user.plan = 'vip'
    edge.limitReached = true
    await submitTyped(limited())
    expect(dialogs()).toEqual(['Hỗ trợ khẩn cấp'])
    expect(box.textContent).toContain('Bạn đã dùng hết lượt.')
  })

  it('bài thường: vẫn ăn mừng như cũ', async () => {
    await submitTyped(text(FEEDBACK))
    expect(dialogs()).toEqual(['Đã xong phiên học'])
    expect(sound.milestone).toHaveBeenCalledTimes(1)
    expect(saved()).toHaveLength(1)
  })
})

describe('Giải thích lại sau bài kiểm', () => {
  async function answerQuestion() {
    vi.mocked(submitPathQuiz).mockResolvedValue({ correct: 1, total: 1, passed: true })
    await mount(<PathStageQuiz pathId="principal-ai" stageId="ai-s1" stageName="Chặng 1" />)
    await clickButton(/Mở bài kiểm/)
    const names = new Set([...box.querySelectorAll('input')].map((i) => i.name))
    for (const name of names) {
      act(() => box.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.click())
    }
    await clickButton(/^Nộp bài/)
    agent.mockResolvedValueOnce(text('Bạn hiểu gì về bài này?'))
    await clickButton(/^Giải thích lại/)
    const answer = pendingAgent()
    await typeAndSend('textarea', 'câu của em', /^Gửi/)
    return answer
  }

  it('ở lại: thẻ hiện tại chỗ, hộp chung im', async () => {
    const answer = await answerQuestion()
    await answer(text('Mình nghe đây.', CONCERN))
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(getSafetyNotice()).toBeNull()
    expect(scrolled.at(-1)).toEqual(CARD_TOP)
    const prompts = agent.mock.calls.map(([body]) => (body as { prompt: unknown }).prompt)
    expect(prompts).toEqual(Array(2).fill({ id: 'path_check', stageId: 'ai-s1' }))
  })

  it('hết lượt: báo lỗi đứng ngay trên thẻ, cùng khối được cuộn tới; gửi lại hỏng thẻ vẫn còn', async () => {
    const answer = await answerQuestion()
    await answer(limited())
    const order = () => [
      box.textContent!.indexOf('Bạn đã dùng hết lượt.'),
      box.textContent!.indexOf('Bạn không đơn độc'),
    ]
    expect(order()[0]).toBeGreaterThan(-1)
    expect(order()[0]).toBeLessThan(order()[1]!)
    expect(scrolled.at(-1)).toEqual(CARD_TOP)
    const again = pendingAgent()
    await clickButton(/^Gửi/)
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    const before = scrolled.length
    await again(Response.json({ error: { message: 'AI đang bận' } }, { status: 502 }))
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(box.textContent).toContain('AI đang bận')
    expect(scrolled.length).toBeGreaterThan(before)
  })

  it('hỏng thì có cả thông báo nổi: dải ngoại tuyến hiện sau có thể đè dòng lỗi trong trang', async () => {
    const answer = await answerQuestion()
    await answer(limited())
    expect(edge.toast.error).toHaveBeenCalledExactlyOnceWith('Bạn đã dùng hết lượt.')
  })

  it('thu gọn bài kiểm trong lúc chờ → thẻ vào hộp chung, không mất', async () => {
    const answer = await answerQuestion()
    await clickButton(/Thu gọn/)
    await answer(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(getSafetyNotice()?.level).toBe('imminent')
  })
})

// Khách đăng nhập hoặc đăng ký ở thẻ trình duyệt khác. Tài khoản mới chưa qua bước chào hỏi nên trang đang mở
// bị thay ngay bằng /onboarding (AllowGuest ở App.tsx).
describe('thẻ trong trang của khách khi trang bị gỡ', () => {
  const shown = () => ({
    page: box.querySelectorAll('[data-support-card]').length,
    dialog: document.querySelectorAll('dialog [data-support-card]').length,
  })
  const NONE = { page: 0, dialog: 0 }
  const show = (page: ReactNode) =>
    mount(
      <StrictMode>
        {page}
        <SafetyNoticeHost />
      </StrictMode>,
    )
  const ONBOARDING = <p>chào bạn mới</p>
  const guest = { id: 'guest_1', name: 'Khách', plan: 'free', isGuest: true }
  const signIn = () => localStorage.setItem(SESSION_MARKER_KEY, 'session:u1')
  const screens = {
    'Luyện nói': async () => {
      await show(<Speaking />)
      agent.mockResolvedValueOnce(text('{"speech":"Hi there","feedback":"","corrected":""}'))
      await clickButton(/Bắt đầu luyện nói/)
      await waitThrottle()
      agent.mockResolvedValueOnce(text('{"speech":"Mình nghe đây"}', CONCERN))
      await typeAndSend('#speaking-input', 'câu của em', /Gửi tin nhắn/)
    },
    Chat: async () => {
      await show(<Chat />)
      agent.mockResolvedValueOnce(text('Hi!'))
      await clickButton(/^Bắt đầu hội thoại/)
      await waitThrottle()
      agent.mockResolvedValueOnce(text('Mình nghe đây.', CONCERN))
      await typeAndSend('#message-input', 'câu của em', /^Gửi tin nhắn/)
    },
    'Giải thích lại sau bài kiểm': async () => {
      vi.mocked(submitPathQuiz).mockResolvedValue({ correct: 1, total: 1, passed: true })
      await show(
        <PathStageQuiz pathId="principal-ai" stageId="ai-s1" stageName="Chặng 1" topics={[]} />,
      )
      await clickButton(/Mở bài kiểm/)
      for (const radio of box.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
        act(() => radio.click())
      await clickButton(/^Nộp bài/)
      agent.mockResolvedValueOnce(text('Bạn hiểu gì về bài này?'))
      await clickButton(/^Giải thích lại/)
      agent.mockResolvedValueOnce(text('Mình nghe đây.', CONCERN))
      await typeAndSend('textarea', 'câu của em', /^Gửi/)
    },
  }
  async function openWithCard(name: string, user: typeof edge.user) {
    edge.user = user
    await screens[name as keyof typeof screens]()
    expect(shown()).toEqual({ page: 1, dialog: 0 })
  }
  afterEach(() => {
    edge.user = { id: 'u1', name: 'Fixture', plan: 'free' }
    edge.stt = false
  })

  describe.each(Object.keys(screens))('%s', (name) => {
    it('khách đăng ký tài khoản mới, trang chuyển sang chào hỏi: thẻ sang hộp chung', async () => {
      await openWithCard(name, guest)
      signIn()
      edge.user = { id: 'u1', name: 'An', plan: 'free' }
      await show(ONBOARDING)
      expect(shown()).toEqual({ page: 0, dialog: 1 })
      act(() => clearStoredToken()) // tài khoản đó rời đi
      expect(shown()).toEqual(NONE)
    })

    it('khách tự rời trang: thẻ không đi theo', async () => {
      await openWithCard(name, guest)
      await show(ONBOARDING)
      expect(shown()).toEqual(NONE)
    })

    it('khách đăng nhập rồi bị người khác thay trước khi trang kịp đổi: thẻ mất', async () => {
      await openWithCard(name, guest)
      act(() => setStoredToken())
      act(() => setStoredToken())
      edge.user = { id: 'u2', name: 'Bình', plan: 'free' }
      await show(ONBOARDING)
      expect(shown()).toEqual(NONE)
    })

    it.each(['tự rời trang', 'đăng xuất', 'bị người khác thay mà dấu phiên không đổi'])(
      'tài khoản %s: thẻ mất',
      async (how) => {
        signIn()
        await openWithCard(name, { id: 'u1', name: 'An', plan: 'free' })
        if (how === 'đăng xuất') act(() => clearStoredToken())
        if (how.startsWith('bị')) edge.user = { id: 'u2', name: 'Bình', plan: 'free' }
        await show(ONBOARDING)
        expect(shown()).toEqual(NONE)
      },
    )
  })

  it('Chat: khách đăng nhập mà trang còn đó thì thẻ ở nguyên chỗ, rời trang sau đó không bật lại', async () => {
    await openWithCard('Chat', guest)
    signIn()
    edge.user = { id: 'u1', name: 'An', plan: 'free' }
    await show(<Chat />)
    expect(shown()).toEqual({ page: 1, dialog: 0 })
    await show(ONBOARDING)
    expect(shown()).toEqual(NONE)
  })

  const sendMore = {
    'Luyện nói': (say: string) => typeAndSend('#speaking-input', say, /Gửi tin nhắn/),
    Chat: (say: string) => typeAndSend('#message-input', say, /^Gửi tin nhắn/),
  }
  const reply = (extra: object) => text('{"speech":"Ok"}', extra)
  const account = { id: 'u1', name: 'An', plan: 'free' }

  it.each([
    ['nhẹ', 'nguy cấp', IMMINENT, 'imminent'],
    ['nguy cấp', 'nhẹ', CONCERN, 'imminent'],
    ['nhẹ', 'nhẹ khác', { safety: buildSafetyNotice('concern', 'abuse') }, 'concern'],
  ])(
    'Luyện nói: thẻ %s trong phòng, khách đăng nhập, thẻ %s về sau: giữ thẻ nặng hơn, ngang nhau thì thẻ mới',
    async (first, _second, extra, level) => {
      await openWithCard('Luyện nói', guest)
      await waitThrottle()
      if (first === 'nguy cấp') {
        agent.mockResolvedValueOnce(reply(IMMINENT))
        await sendMore['Luyện nói']('câu nặng')
        await waitThrottle()
      }
      const answer = pendingAgent()
      await sendMore['Luyện nói']('câu sau')
      signIn()
      await answer(reply(extra))
      expect(shown()).toEqual({ page: 0, dialog: 1 })
      expect(getSafetyNotice()?.level).toBe(level)
      if (first === 'nhẹ') expect(getSafetyNotice()?.category).toBe(extra.safety.category)
    },
  )

  it('Chat: khách đăng nhập lúc chờ, thẻ mới về trong trang: hộp chung không bật thẻ cũ', async () => {
    await openWithCard('Chat', guest)
    await waitThrottle()
    const answer = pendingAgent()
    await sendMore.Chat('câu sau')
    signIn()
    await answer(reply(IMMINENT))
    expect(shown()).toEqual({ page: 1, dialog: 0 })
  })

  it('Chat: khách đăng ký lúc chờ, thẻ đầu tiên về rồi trang mới sang chào hỏi: thẻ sang hộp chung', async () => {
    edge.user = guest
    await show(<Chat />)
    agent.mockResolvedValueOnce(text('Hi!'))
    await clickButton(/^Bắt đầu hội thoại/)
    await waitThrottle()
    const answer = pendingAgent()
    await sendMore.Chat('câu của em')
    signIn()
    await answer(reply(CONCERN))
    expect(shown()).toEqual({ page: 1, dialog: 0 })
    // Trang bị thay ngay khi biết là ai, màn Chat không kịp vẽ lại với tài khoản mới.
    edge.user = account
    await show(ONBOARDING)
    expect(shown()).toEqual({ page: 0, dialog: 1 })
  })

  // Máy chủ lỗi lúc mở trang: còn dấu phiên nhưng ứng dụng chạy như khách.
  describe.each(['Luyện nói', 'Chat'] as const)(
    '%s, còn dấu phiên mà chưa hỏi được là ai',
    (name) => {
      beforeEach(signIn)

      it('câu sau có thẻ mới: chỉ một thẻ, trong trang', async () => {
        await openWithCard(name, guest)
        await waitThrottle()
        agent.mockResolvedValueOnce(reply(IMMINENT))
        await sendMore[name]('câu sau')
        expect(shown()).toEqual({ page: 1, dialog: 0 })
      })

      it('tự mở phòng mới hoặc rời trang: thẻ không bật ra', async () => {
        await openWithCard(name, guest)
        await clickButton(/^(Phòng mới|Hội thoại mới)/)
        expect(shown()).toEqual(NONE)
        await show(ONBOARDING)
        expect(shown()).toEqual(NONE)
        await openWithCard(name, guest)
        await show(ONBOARDING)
        expect(shown()).toEqual(NONE)
      })
    },
  )

  it.each(['mới có dấu phiên', 'đã có dấu phiên từ trước'])(
    'Luyện nói: %s, biết là ai trong cùng lần vẽ thì thẻ theo sang hộp chung',
    async (when) => {
      if (when.startsWith('đã')) signIn()
      await openWithCard('Luyện nói', guest)
      signIn()
      edge.user = account
      await show(<Speaking />)
      expect(shown()).toEqual({ page: 0, dialog: 1 })
    },
  )

  it.each(['Luyện nói', 'Chat'] as const)(
    '%s: khách đã mở phòng mới rồi mới đăng ký: thẻ của phòng cũ không bật lại',
    async (name) => {
      await openWithCard(name, guest)
      await clickButton(/^(Phòng mới|Hội thoại mới)/)
      signIn()
      edge.user = account
      await show(ONBOARDING)
      expect(shown()).toEqual(NONE)
    },
  )

  it('Luyện nói: đang chờ AI thì khách đăng nhập, lượt cũ bị bỏ: thẻ của lượt trước vẫn còn', async () => {
    await openWithCard('Luyện nói', guest)
    await waitThrottle()
    const answer = pendingAgent()
    await typeAndSend('#speaking-input', 'câu thứ hai', /Gửi tin nhắn/)
    signIn()
    await answer(text('{"speech":"Ok"}'))
    expect(shown()).toEqual({ page: 0, dialog: 1 })
  })

  it.each(['có chữ nghe tạm', 'đếm ngược trước khi gửi'])(
    'Luyện nói: khách đăng nhập lúc %s: thẻ của lượt trước vẫn còn',
    async (when) => {
      await openWithCard('Luyện nói', guest)
      await waitThrottle()
      edge.stt = true
      await show(<Speaking />)
      await clickButton(/^Bắt đầu ghi âm/)
      const [, onResult, onEnd] = vi.mocked(startListening).mock.lastCall!
      if (when.startsWith('đếm')) act(() => onEnd('câu thứ hai'))
      signIn()
      if (when.startsWith('đếm')) await act(async () => void vi.advanceTimersByTime(1000))
      else act(() => onResult({ transcript: 'câu', isFinal: false } as never))
      expect(shown()).toEqual({ page: 0, dialog: 1 })
    },
  )
})

describe('Phỏng vấn ngược', () => {
  beforeEach(() => void (edge.stt = true))
  afterEach(() => void (edge.stt = false))

  async function gradeWith(reply: Response) {
    const user = { id: 'u1', plan: 'free' } as User
    await mount(<ReverseInterview user={user} isA uiLang="vi" onExit={() => {}} />)
    await clickButton(/^Trả lời bằng giọng nói/)
    act(() => vi.mocked(startListening).mock.calls[0]![2]('câu của em'))
    agent.mockResolvedValueOnce(reply)
    await clickButton(/^AI chấm điểm/)
  }

  it('imminent: câu cố định đọc được trên trang, thẻ ở hộp chung', async () => {
    await gradeWith(
      Response.json({ error: { message: 'Hãy gọi 111' }, ...IMMINENT }, { status: 422 }),
    )
    expect(box.textContent).toContain('Hãy gọi 111')
    expect(box.textContent).not.toContain('Không chấm được')
    expect(getSafetyNotice()?.level).toBe('imminent')
  })

  it('gói trả phí hết lượt: có thẻ, báo đúng là hết lượt chứ không phải "thử lại"', async () => {
    edge.limitReached = true
    await gradeWith(limited())
    expect(getSafetyNotice()?.level).toBe('concern')
    expect(box.textContent).toContain('Bạn đã dùng hết lượt.')
    expect(box.textContent).not.toContain('Không chấm được')
  })

  it('concern mà AI trả sai khuôn: vẫn câu báo lỗi chung, không lộ chuỗi kỹ thuật', async () => {
    await gradeWith(text('không phải JSON', CONCERN))
    expect(box.textContent).toContain('Không chấm được câu trả lời')
    expect(getSafetyNotice()?.level).toBe('concern')
  })

  it('lỗi thường: giữ câu báo lỗi chung như cũ', async () => {
    await gradeWith(Response.json({ error: { message: 'provider down' } }, { status: 502 }))
    expect(box.textContent).toContain('Không chấm được câu trả lời')
    expect(getSafetyNotice()).toBeNull()
  })
})

describe('`prompt` mỗi màn gửi lên máy chủ', () => {
  const sent = () => agent.mock.calls.map(([body]) => (body as { prompt: unknown }).prompt)
  beforeEach(() => {
    // Trẻ nhỏ, trình độ khác mặc định: thiếu tham số nào là thấy ngay.
    cacheOnboarding('u1', {
      ageGroup: 'nhi_dong',
      level: 'beginner',
      goal: 'travel',
      dailyMinutes: 10,
    })
    agent.mockImplementation(async () => text('{"speech":"Hi!","feedback":"","corrected":""}'))
  })

  it.each([
    [
      'chat',
      'hotel_travel',
      <Chat key="c" />,
      /^Bắt đầu hội thoại/,
      '#message-input',
      /^Gửi tin nhắn/,
    ],
    [
      'speaking',
      'small_talk',
      <Speaking key="s" />,
      /^Bắt đầu luyện nói/,
      'main input[inputmode="text"]',
      /^(Gửi|Send)/,
    ],
  ])('%s: lúc mở và lượt sau đều đủ tham số', async (id, situation, page, start, input, send) => {
    await mount(page, '/?words=apple,%20off%20the%20beaten%20path')
    await clickButton(start)
    await waitThrottle()
    await typeAndSend(input, 'Hello', send)
    const prompt = {
      id,
      dir: 'A',
      level: 'beginner',
      situation,
      targetWords: ['apple', 'off the beaten path'],
      ageGroup: 'nhi_dong',
    }
    expect(sent()).toEqual([prompt, prompt])
  })

  // Mỗi chiều một lượt: đảo A/B hay nhầm chế độ là máy chủ dựng sai khuôn chấm.
  describe.each(['A', 'B'] as const)('lượt chấm, chiều %s', (dir) => {
    beforeEach(() => localStorage.setItem('et_direction', dir))

    it.each([
      ['chat_eval', <Chat key="c" />, /^(Bắt đầu hội thoại|Start)/, '#message-input'],
      [
        'speaking_eval',
        <Speaking key="s" />,
        /^(Bắt đầu luyện nói|Start)/,
        'main input[inputmode="text"]',
      ],
    ])('%s cuối phiên', async (id, page, start, input) => {
      await mount(page)
      await clickButton(start)
      for (let i = 0; i < 3; i++) {
        await waitThrottle()
        await typeAndSend(input, 'Hello', /^(Gửi|Send)/)
      }
      await waitThrottle()
      agent.mockClear()
      await clickButton(/^(Kết thúc & chấm điểm|End & grade)/)
      expect(sent()).toEqual([{ id, dir }])
    })

    const lines = [
      { who: 'A' as const, en: 'Hi Tom', vi: 'Chào Tom' },
      { who: 'B' as const, en: 'Hi Lan', vi: 'Chào Lan' },
    ]
    const lesson = {
      id: 1,
      title: 'Bài thử',
      situation: 's',
      speakerAName: { vi: 'Lan', en: 'Lan' },
      speakerBName: { vi: 'Tom', en: 'Tom' },
      turns: lines.map(({ who, ...line }) => ({ speaker: who, ...line })),
    }
    const learner = { isA: dir === 'A', plan: 'vip' as const, userId: 'u1' }
    const speakers = {
      speakerA: { vi: 'Lan', en: 'Lan' },
      speakerB: { vi: 'Tom', en: 'Tom' },
    }
    it.each([
      [
        'hội thoại theo cấp',
        <DialogueView
          key="d"
          {...learner}
          dialogue={{ titleVi: 'Thử', titleEn: 'Try', ...speakers, lines }}
          accent={ACCENT.sky}
          onBack={() => {}}
        />,
      ],
      ['bài hội thoại mẫu', <LessonView key="l" {...learner} lesson={lesson} color={COLORS[0]!} />],
    ])('đóng vai ở %s', async (_name, page) => {
      agent.mockResolvedValue(text(SCORES))
      await mount(page)
      await clickButton(/^(Đóng vai|Role-play)/)
      await clickButton(/^Tom/)
      await waitThrottle() // vai AI đọc xong thì tới lượt người học
      await clickButton(/^(Bỏ qua|Skip)/)
      await waitThrottle()
      await clickButton(/^(Kết thúc & chấm điểm|Finish & grade)/)
      expect(agent.mock.calls).toEqual([
        [
          {
            prompt: { id: 'speaking_eval', dir },
            messages: [
              { role: 'assistant', content: dir === 'A' ? 'Hi Tom' : 'Chào Tom' },
              { role: 'user', content: '' },
            ],
          },
        ],
      ])
    })
  })

  it('Luyện viết gửi nhóm tuổi', async () => {
    await mount(<Writing />)
    fill('#prompt-input', 'Đề bài')
    await typeAndSend('#essay-input', 'I like my school. '.repeat(10), /^Chấm bài ngay/)
    expect(sent()).toEqual([{ id: 'writing_eval', dir: 'A', ageGroup: 'nhi_dong' }])
  })

  it('Thử thách gửi đúng chủ đề đang hiện, bản ghi là tin người học', async () => {
    const entry = { transcript: 'x', feedback: null, durationSec: 0, wordCount: 1 }
    for (const [i, day] of ['2026-01-05', '2026-01-06'].entries()) {
      saveEntry('u1', { ...entry, day, challengeDay: i + 1, topicDay: i + 1 })
    }
    agent.mockResolvedValue(text('{"praise":"p","corrections":[],"upgrade":"u"}'))
    await mount(<Challenge />)
    if (!box.querySelector('textarea')) await clickButton(/Gõ thay|^Bắt đầu quay/)
    await typeAndSend('textarea', 'My day was fun.', /^Nộp challenge/)
    expect(agent.mock.calls).toEqual([
      [
        {
          prompt: { id: 'challenge_feedback', dir: 'A', topicDay: 3 },
          messages: [{ role: 'user', content: 'My day was fun.' }],
        },
      ],
    ])
  })
})
