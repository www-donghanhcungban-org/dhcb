// Người học đổi màn, rời trang hay đóng hộp trợ giúp trong lúc Bạn Đồng Hành đang trả lời: thẻ số hỗ
// trợ về muộn phải hiện ở hộp chung, còn lời đáp muộn thì bỏ. Chạy companionApi thật, chỉ giả mạng.
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION_MARKER_KEY, clearStoredToken, setStoredToken } from '@core/authHeader'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import LearningCompanionPanel from './components/learning/LearningCompanionPanel'
import { LATE_SAFETY_MS, sendCompanionMessageStream } from './lib/companionApi'
import { dismissSafetyNotice, getSafetyNotice, subscribeSafetyNotice } from './lib/safetyNotice'
import Companion from './pages/companion/Companion'

type StudioDialogueProps = ComponentProps<
  typeof import('./components/CompanionStudios/StudioDialogue').default
>

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
const edge = vi.hoisted(() => ({ toastError: vi.fn(), speak: vi.fn(async () => 1) }))
vi.mock('./components/Layout', () => ({ default: () => null }))
vi.mock('./components/MeshTelemetry/RealtimeTelemetryBar', () => ({ default: () => null }))
vi.mock('./components/Companion3D/ConversationPortrait', () => ({ default: () => null }))
vi.mock('./components/CompanionStudios/StudioDialogue', () => ({
  default: ({
    voice,
    messages,
    handleSend,
    setViewMode,
    setSelectedDomain,
  }: StudioDialogueProps) => (
    <div>
      <output>{messages.map((m) => `${m.text}${m.safety ? '[thẻ]' : ''}`).join('|')}</output>
      <button onClick={() => handleSend('câu một')}>GỬI</button>
      <button onClick={() => handleSend('câu bằng giọng', true)}>GỬI-GIỌNG</button>
      <button onClick={voice.stopSession}>DỪNG</button>
      <button onClick={() => setViewMode('voice')}>GIỌNG-NÓI</button>
      <button onClick={() => setSelectedDomain('learning')}>LĨNH-VỰC</button>
    </div>
  ),
}))
vi.mock('@core/PageShell', () => ({
  MAIN_CONTENT_ID: 'main-content',
  PageShell: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))
const user = { id: 'u1', name: 'Fixture', plan: 'free' }
vi.mock('./context/useAuth', () => ({ useAuth: () => ({ user }) }))
vi.mock('@core/ToastProvider', () => ({
  useToast: () => ({ error: edge.toastError, success: vi.fn(), info: vi.fn() }),
}))
vi.mock('./lib/tts', () => ({
  speak: edge.speak,
  stopSpeaking: vi.fn(),
  isLessonAudioBusy: () => false,
  startScopedSpeech: vi.fn(),
}))
vi.mock('./lib/companionMemoryApi', () => ({
  fetchCompanionMemorySettings: async () => ({ rememberMemories: false, useHistory: false }),
  updateCompanionMemorySettings: vi.fn(),
}))
vi.mock('./lib/onboarding', () => ({ useOnboarding: () => null }))

const CONCERN = { safety: buildSafetyNotice('concern', 'self_harm') }
const sse = (event: string, data: object) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
const DONE = sse('done', { reply: 'lời đáp muộn', ...CONCERN })

/** Một yêu cầu đang treo: test tự trả phần đầu, tự bơm từng mẩu, và thấy được nó còn nối hay đã ngắt. */
class Turn {
  readonly signal: AbortSignal
  answer!: (response: Response) => void
  readonly response: Promise<Response>
  private stream!: ReadableStreamDefaultController<Uint8Array>
  constructor(init?: RequestInit) {
    this.signal = init!.signal!
    this.response = new Promise((resolve, reject) => {
      this.answer = resolve
      this.signal.addEventListener('abort', () => reject(new DOMException('đã ngắt', 'AbortError')))
    })
  }
  open() {
    this.answer(new Response(new ReadableStream({ start: (c) => void (this.stream = c) })))
  }
  push(text: string) {
    try {
      this.stream.enqueue(new TextEncoder().encode(text))
    } catch {
      // Phía ứng dụng đã ngắt.
    }
  }
  end() {
    this.ended = true
    this.stream.close()
  }
  private ended = false
  get closed() {
    return this.ended || this.signal.aborted
  }
}

let turns: Turn[]
let root: Root
let box: HTMLDivElement
async function settle() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve()
  })
}
async function mount(node: ReactNode) {
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>))
  await settle()
}
async function click(label: string) {
  const button = [...box.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  if (!button) throw new Error(`Không thấy nút ${label}`)
  act(() => button.click())
  await settle()
}
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  localStorage.clear()
  sessionStorage.clear()
  setStoredToken()
  vi.clearAllMocks()
  turns = []
  vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return Promise.resolve(Response.json({ messages: [] }))
    const turn = new Turn(init)
    turns.push(turn)
    return turn.response
  })
  vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
  box = document.createElement('div')
  document.body.appendChild(box)
  root = createRoot(box)
})
afterEach(async () => {
  act(() => root.unmount())
  act(() => dismissSafetyNotice())
  // Đếm TRƯỚC khi tua: chỉ lượt còn chờ thẻ mới được giữ hẹn giờ, mỗi lượt một cái.
  expect(vi.getTimerCount(), 'hẹn giờ thừa').toBe(turns.filter((t) => !t.closed).length)
  await wait(LATE_SAFETY_MS)
  expect(vi.getTimerCount(), 'không để lại hẹn giờ').toBe(0)
  expect(
    turns.every((t) => t.closed),
    'không để lại kết nối',
  ).toBe(true)
  box.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function sendFromCompanion() {
  await mount(<Companion />)
  await click('GỬI')
  expect(turns).toHaveLength(1)
}
async function askInLesson() {
  await mount(
    <LearningCompanionPanel activity={['Luyện nghe', 'Gợi ý']} userId="u1" gender={null} />,
  )
  await click('Gợi ý')
  await click('Gửi câu hỏi')
  expect(turns).toHaveLength(1)
}
const elsewhere = () => mount(<p>trang khác</p>)

describe('thẻ về sau khi người học đã rời lượt đó', () => {
  const ways = [
    ['đổi sang màn giọng nói', sendFromCompanion, () => click('GIỌNG-NÓI')],
    ['đổi lĩnh vực', sendFromCompanion, () => click('LĨNH-VỰC')],
    ['rời trang Bạn Đồng Hành', sendFromCompanion, elsewhere],
    ['đóng hộp trợ giúp trong bài', askInLesson, elsewhere],
  ] as const

  it.each(ways)('%s: thẻ vào hộp chung, lời đáp muộn bị bỏ', async (_way, send, leave) => {
    await send()
    turns[0]!.open()
    await settle()
    await leave()
    expect(getSafetyNotice()).toBeNull()
    turns[0]!.push(sse('meta', { intent: 'x', targetDomain: 'learning' }) + sse('safety', CONCERN))
    turns[0]!.push(sse('chunk', { delta: 'lời đáp muộn' }) + DONE)
    await settle()
    expect(getSafetyNotice()?.level).toBe('concern')
    expect(turns[0]!.closed, 'có thẻ rồi thì ngắt ngay').toBe(true)
    expect(box.textContent).not.toContain('lời đáp muộn')
    expect(box.textContent).not.toContain('[thẻ]')
    expect(edge.speak).not.toHaveBeenCalled()
    expect(edge.toastError).not.toHaveBeenCalled()
  })

  it.each(
    ways.flatMap(([way, send, leave]) =>
      [429, 500].map((status) => [`${way}, mã ${status}`, send, leave, status] as const),
    ),
  )('%s: lỗi kèm thẻ vẫn vào hộp chung, không báo lỗi muộn', async (_w, send, leave, status) => {
    await send()
    await leave()
    turns[0]!.answer(Response.json({ error: 'Hết lượt', ...CONCERN }, { status }))
    await settle()
    expect(getSafetyNotice()?.level).toBe('concern')
    expect(edge.toastError).not.toHaveBeenCalled()
  })

  it('rời trước khi máy chủ trả gì: vẫn chờ, thẻ chỉ nằm ở sự kiện cuối cũng hiện', async () => {
    await sendFromCompanion()
    await elsewhere()
    turns[0]!.open()
    turns[0]!.push(DONE)
    await settle()
    expect(getSafetyNotice()?.level).toBe('concern')
  })

  it('lượt mới gửi trong lúc lượt cũ còn chờ: mỗi lượt một chỗ, không lẫn', async () => {
    await sendFromCompanion()
    turns[0]!.open()
    await click('GIỌNG-NÓI')
    await click('GỬI')
    turns[1]!.open()
    turns[0]!.push(sse('safety', CONCERN) + DONE)
    turns[1]!.push(sse('done', { reply: 'lời đáp mới' }))
    await settle()
    expect(getSafetyNotice()?.level).toBe('concern')
    expect(box.textContent).toContain('lời đáp mới')
    expect(box.textContent).not.toContain('lời đáp muộn')
  })

  it('ở lại thì thẻ hiện trong trang, hộp chung im', async () => {
    await sendFromCompanion()
    turns[0]!.open()
    turns[0]!.push(sse('safety', CONCERN))
    await settle()
    expect(box.textContent).toContain('[thẻ]')
    expect(getSafetyNotice()).toBeNull()
  })

  it('bấm Dừng khi đang chờ chỉ tắt phần đọc: thẻ và lời đáp vẫn hiện trong trang', async () => {
    await mount(<Companion />)
    await click('GỬI-GIỌNG')
    turns[0]!.open()
    await settle()
    await click('DỪNG')
    expect(turns[0]!.closed).toBe(false)
    turns[0]!.push(sse('safety', CONCERN) + DONE)
    await settle()
    expect(box.textContent).toContain('lời đáp muộn[thẻ]')
    expect(getSafetyNotice()).toBeNull()
    expect(edge.speak).not.toHaveBeenCalled()
  })
})

describe('Bạn Đồng Hành, vẫn ở trong trang', () => {
  it('luồng đứt giữa chừng: bong bóng giữ chữ dở và ghi thêm lỗi', async () => {
    await sendFromCompanion()
    turns[0]!.open()
    turns[0]!.push(sse('chunk', { delta: 'Mình nghĩ là bạn nên' }))
    await settle()
    turns[0]!.end()
    await settle()
    expect(box.textContent).toContain('Mình nghĩ là bạn nên')
    expect(box.textContent).toContain('Lỗi khi gửi yêu cầu tới Companion')
  })

  it.each([
    ['sự kiện riêng', sse('safety', CONCERN) + DONE],
    ['chỉ ở sự kiện cuối', DONE],
  ])('hộp thoại đang che trang, thẻ ở %s: hiện cả ở hộp chung, một lần', async (_label, body) => {
    await sendFromCompanion()
    const cover = document.createElement('dialog')
    cover.setAttribute('open', '')
    box.parentElement!.append(cover)
    const shown = vi.fn()
    const stop = subscribeSafetyNotice(shown)
    turns[0]!.open()
    turns[0]!.push(body)
    await settle()
    cover.remove()
    stop()
    expect(getSafetyNotice()?.level).toBe('concern')
    expect(shown).toHaveBeenCalledTimes(1)
    expect(box.textContent).toContain('[thẻ]')
  })
})

describe('không chờ quá mức cần', () => {
  it('AI đã bắt đầu trả lời thì lượt đó không có thẻ: ngắt ngay', async () => {
    await sendFromCompanion()
    turns[0]!.open()
    await elsewhere()
    turns[0]!.push(sse('meta', { intent: 'x', targetDomain: 'learning' }))
    await settle()
    expect(turns[0]!.closed).toBe(false)
    turns[0]!.push(sse('chunk', { delta: 'x' }))
    await settle()
    expect(turns[0]!.closed).toBe(true)
    expect(getSafetyNotice()).toBeNull()
  })

  it.each([
    ['chưa có phản hồi', false],
    ['đang mở luồng', true],
  ])('%s: hết trần thời gian thì ngắt', async (_label, opened) => {
    await sendFromCompanion()
    if (opened) turns[0]!.open()
    await elsewhere()
    await wait(LATE_SAFETY_MS - 1)
    expect(turns[0]!.closed).toBe(false)
    await wait(1)
    expect(turns[0]!.closed).toBe(true)
  })

  it('còn ở lại thì trần thời gian không áp dụng', async () => {
    await sendFromCompanion()
    turns[0]!.open()
    await wait(LATE_SAFETY_MS * 2)
    expect(turns[0]!.closed).toBe(false)
  })
})

describe('đăng xuất, đổi tài khoản: bỏ hẳn', () => {
  it('đã đăng xuất lúc rời trang: ngắt ngay', async () => {
    await sendFromCompanion()
    turns[0]!.open()
    clearStoredToken()
    await elsewhere()
    expect(turns[0]!.closed).toBe(true)
  })

  it.each([
    ['đăng xuất', clearStoredToken],
    ['đăng nhập tài khoản khác', () => setStoredToken()],
  ])('%s sau khi rời trang: thẻ của người trước không hiện', async (_label, change) => {
    await sendFromCompanion()
    turns[0]!.open()
    await elsewhere()
    change()
    turns[0]!.push(sse('safety', CONCERN) + DONE)
    await settle()
    expect(getSafetyNotice()).toBeNull()
    expect(turns[0]!.closed).toBe(true)
  })

  it('trình duyệt chặn bộ nhớ: vẫn chờ thẻ, đăng xuất vẫn bỏ được', async () => {
    localStorage.removeItem(SESSION_MARKER_KEY)
    await sendFromCompanion()
    turns[0]!.open()
    await elsewhere()
    expect(turns[0]!.closed).toBe(false)
    clearStoredToken()
    expect(turns[0]!.closed).toBe(true)
  })

  it('hộp trợ giúp trong bài còn mở lúc phiên đổi: thẻ không hiện', async () => {
    await askInLesson()
    turns[0]!.open()
    await settle()
    act(() => clearStoredToken())
    turns[0]!.push(sse('safety', CONCERN) + DONE)
    await settle()
    expect(box.querySelector('[data-support-card]')).toBeNull()
    expect(getSafetyNotice()).toBeNull()
  })
})

describe('sendCompanionMessageStream với onLateSafety', () => {
  const start = (signal: AbortSignal, onLateSafety = vi.fn()) => {
    const seen = { onChunk: vi.fn(), onSafety: vi.fn(), onDone: vi.fn(), onError: vi.fn() }
    const result = sendCompanionMessageStream({ message: 'x' }, seen, {
      signal,
      onLateSafety,
    }).then(
      () => 'xong',
      (e: Error) => e.name,
    )
    return { seen, onLateSafety, result }
  }

  it('sau khi huỷ không gọi lại nơi gọi, báo AbortError; thẻ sai khuôn thì bỏ', async () => {
    const page = new AbortController()
    const { seen, onLateSafety, result } = start(page.signal)
    await settle()
    turns[0]!.open()
    page.abort()
    turns[0]!.push(sse('safety', { safety: { level: 'concern', resources: [] } }) + DONE)
    expect(await result).toBe('AbortError')
    for (const callback of Object.values(seen)) expect(callback).not.toHaveBeenCalled()
    expect(onLateSafety).toHaveBeenCalledExactlyOnceWith(CONCERN.safety)
  })

  it('đã huỷ từ trước hoặc trước khi gửi: không có yêu cầu nào', async () => {
    expect(await start(AbortSignal.abort()).result).toBe('AbortError')
    const page = new AbortController()
    const { result } = start(page.signal)
    page.abort()
    expect(await result).toBe('AbortError')
    expect(turns).toHaveLength(0)
  })

  it('không huỷ: trả kết quả như thường, không giữ hẹn giờ', async () => {
    const page = new AbortController()
    const { seen, onLateSafety, result } = start(page.signal)
    await settle()
    turns[0]!.open()
    await settle()
    turns[0]!.push(sse('safety', CONCERN) + DONE)
    await settle()
    expect(seen.onSafety).toHaveBeenCalledTimes(1)
    expect(seen.onDone).toHaveBeenCalledTimes(1)
    turns[0]!.end()
    expect(await result).toBe('xong')
    page.abort() // rời trang sau khi đã có đủ
    expect(onLateSafety).not.toHaveBeenCalled()
  })
})
