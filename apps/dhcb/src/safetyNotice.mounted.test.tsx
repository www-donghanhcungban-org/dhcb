// safetyNotice.mounted.test.tsx — thẻ số hỗ trợ từ /api/agent phải tới được mắt người học ở mọi
// màn: trò chuyện hiện ngay dưới lời đáp, màn khác hiện ở hộp chung. Mount trang thật, giả mạng.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import Chat from './pages/subjects/english/Chat'
import Speaking from './pages/subjects/english/Speaking'
import SafetyNoticeHost from './components/SafetyNoticeHost'
import { callClaude } from './lib/ai'
import { dismissSafetyNotice, getSafetyNotice, readSafetyNotice } from './lib/safetyNotice'
import { addMistake } from './lib/mistakes'
import { getChatSessions, getUsage } from './lib/storage'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
const edge = vi.hoisted(() => ({
  user: { id: 'u1', name: 'Fixture', plan: 'free' },
  speakBilingual: vi.fn(async () => 1),
}))
vi.mock('./components/Layout', () => ({ default: () => null }))
vi.mock('./context/useAuth', () => ({ useAuth: () => ({ user: edge.user }) }))
vi.mock('@core/ToastProvider', () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }),
}))
vi.mock('@core/authHeader', async (original) => ({
  ...(await original<typeof import('@core/authHeader')>()),
  getAuthHeader: () => ({}),
}))
vi.mock('./lib/tts', async (original) => ({
  ...(await original<typeof import('./lib/tts')>()),
  speakBilingual: edge.speakBilingual,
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
vi.mock('./lib/mistakes', () => ({ addMistake: vi.fn(), scheduleMistakeSync: vi.fn() }))
vi.mock('./lib/errorTracking', () => ({ captureException: vi.fn(async () => {}) }))

const text = (t: string, extra: object = {}) =>
  Response.json({ content: [{ type: 'text', text: t }], ...extra })
const CONCERN = { safety: buildSafetyNotice('concern', 'self_harm') }
const IMMINENT = { safety: buildSafetyNotice('imminent', 'abuse') }

let root: Root
let box: HTMLDivElement
const agent = vi.fn<() => Promise<Response>>()

async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}
async function mount(node: ReactNode) {
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>))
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
async function typeAndSend(selector: string, value: string, send: RegExp) {
  const input = box.querySelector<HTMLInputElement>(selector)!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await clickButton(send)
}
/** Chờ hết khoảng nghỉ giữa hai lượt (useApiThrottle). */
async function waitThrottle() {
  for (let i = 0; i < 6; i++) await act(async () => vi.advanceTimersByTime(1000))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  localStorage.clear()
  vi.clearAllMocks()
  agent.mockReset()
  vi.stubGlobal('fetch', (url: string) =>
    url === '/api/agent' ? agent() : Promise.resolve(Response.json({})),
  )
  vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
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
  const dialog = () => document.body.querySelector('[role="dialog"]')

  it('màn không tự hiện thẻ → hộp chung hiện số gọi được, đóng được', async () => {
    await mount(<SafetyNoticeHost />)
    expect(dialog()).toBeNull()
    agent.mockResolvedValue(text('{"ok":1}', CONCERN))
    await act(async () => expect(await callClaude([], 's')).toBe('{"ok":1}'))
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
      await expect(callClaude([], 's', 1, 'writing', 'grade', 'writing_eval')).rejects.toThrow(
        'Hãy gọi 111',
      )
    })
    expect(dialog()?.textContent).toContain('Hãy gọi một người thật ngay bây giờ')
  })

  it('màn tự hiện thẻ (onSafety) thì hộp chung im; phản hồi thường không có thẻ', async () => {
    const onSafety = vi.fn()
    agent.mockResolvedValueOnce(text('a', CONCERN)).mockResolvedValueOnce(text('b'))
    const ask = () => callClaude([], 's', undefined, undefined, undefined, undefined, { onSafety })
    await ask()
    await ask()
    expect(onSafety).toHaveBeenCalledTimes(1)
    expect(getSafetyNotice()).toBeNull()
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

describe('Chat', () => {
  async function openAndSay(reply: Response) {
    agent.mockResolvedValueOnce(text('Hi!'))
    await mount(<Chat />)
    await clickButton(/^Bắt đầu hội thoại/)
    await waitThrottle()
    agent.mockResolvedValueOnce(reply)
    await typeAndSend('#message-input', 'câu của em', /^Gửi tin nhắn/)
  }

  it('concern: thẻ nằm dưới lời đáp, câu không vào sổ lỗi, thẻ không vào lịch sử', async () => {
    await openAndSay(text('Mình nghe đây.\n✅ Nhận xét: thiếu mạo từ', CONCERN))
    const html = box.textContent!
    expect(html.indexOf('Bạn không đơn độc')).toBeGreaterThan(html.indexOf('Mình nghe đây.'))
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

  it('câu thường: không thẻ, nhận xét vẫn vào sổ lỗi như cũ', async () => {
    await openAndSay(text('Great.\n✅ Nhận xét: thiếu mạo từ'))
    expect(box.querySelector('a[href="tel:111"]')).toBeNull()
    expect(addMistake).toHaveBeenCalledTimes(1)
  })
})

describe('Speaking', () => {
  async function openAndSay(reply: Response) {
    agent.mockResolvedValueOnce(text('{"speech":"Hi!","feedback":"","corrected":""}'))
    await mount(<Speaking />)
    await clickButton(/^Bắt đầu luyện nói/)
    await waitThrottle()
    edge.speakBilingual.mockClear()
    agent.mockResolvedValueOnce(reply)
    await typeAndSend('main input[inputmode="text"]', 'câu của em', /^(Gửi|Send)/)
  }

  it('imminent là chữ thường, không phải JSON: hiện nguyên văn + thẻ, không tự đọc to', async () => {
    await openAndSay(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(box.textContent).toContain('Mình đang ở đây với bạn.')
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(edge.speakBilingual).not.toHaveBeenCalled()
    expect(getUsage('u1').speakingCount).toBe(1)
  })

  it('concern: dù AI có sửa lỗi, câu cũng không vào sổ lỗi', async () => {
    await openAndSay(text('{"speech":"Mình nghe đây.","feedback":"x","corrected":"y"}', CONCERN))
    expect(box.textContent).toContain('Bạn không đơn độc')
    expect(addMistake).not.toHaveBeenCalled()
  })

  it('câu thường: vẫn đọc to và ghi sổ lỗi như cũ', async () => {
    await openAndSay(text('{"speech":"Nice.","feedback":"x","corrected":"y"}'))
    expect(edge.speakBilingual).toHaveBeenCalledTimes(1)
    expect(addMistake).toHaveBeenCalledTimes(1)
    expect(box.querySelector('a[href="tel:111"]')).toBeNull()
  })
})
