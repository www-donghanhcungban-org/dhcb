// safetyNotice.mounted.test.tsx — thẻ số hỗ trợ từ /api/agent phải tới được mắt người học ở mọi
// màn: trò chuyện hiện ngay dưới lời đáp, màn khác hiện ở hộp chung. Mount trang thật, giả mạng.
// Cuối file: mỗi màn gửi đúng `prompt` (nhóm tuổi, từ mục tiêu, chủ đề) — cùng bộ mount.
import { act, type ReactNode } from 'react'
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
import { submitPathQuiz } from './lib/programmingPathQuiz'
import { startListening } from './lib/stt'
import type { User } from './types'
import SafetyNoticeHost from './components/SafetyNoticeHost'
import { callClaude } from './lib/ai'
import { dismissSafetyNotice, getSafetyNotice, readSafetyNotice } from './lib/safetyNotice'
import { addMistake, addMistakes, scheduleMistakeSync } from './lib/mistakes'
import { getChatSessions, getUsage } from './lib/storage'
import { saveEntry } from './lib/challenge'
import { cacheOnboarding } from './lib/onboarding'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
const edge = vi.hoisted(() => ({
  user: { id: 'u1', name: 'Fixture', plan: 'free' },
  speakBilingual: vi.fn(async () => 1),
  stt: false, // có micro thì Luyện nói ẩn ô gõ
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
vi.mock('./lib/mistakes', () => ({
  addMistake: vi.fn(),
  addMistakes: vi.fn(),
  scheduleMistakeSync: vi.fn(),
}))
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
  vi.clearAllMocks()
  agent.mockReset()
  vi.stubGlobal('fetch', (url: string, init?: { body?: string }) =>
    url === '/api/agent' ? agent(JSON.parse(init!.body!)) : Promise.resolve(Response.json({})),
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

  it('imminent là chữ thường, không phải JSON: hiện nguyên văn + thẻ, không tự đọc to', async () => {
    await openAndSay(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(box.textContent).toContain('Mình đang ở đây với bạn.')
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(getSafetyNotice()).toBeNull()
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
    expect(document.body.querySelector('[role="dialog"] a[href="tel:111"]')).not.toBeNull()
    expect(addMistakes).not.toHaveBeenCalled()
    expect(scheduleMistakeSync).not.toHaveBeenCalled()
  })

  it('bài thường: không thẻ, lỗi vẫn vào sổ như cũ', async () => {
    await submitEssay(text(RESULT))
    expect(getSafetyNotice()).toBeNull()
    expect(addMistakes).toHaveBeenCalledTimes(1)
    expect(scheduleMistakeSync).toHaveBeenCalledTimes(1)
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
  })

  it('thu gọn bài kiểm trong lúc chờ → thẻ vào hộp chung, không mất', async () => {
    const answer = await answerQuestion()
    await clickButton(/Thu gọn/)
    await answer(text('Mình đang ở đây với bạn.', IMMINENT))
    expect(getSafetyNotice()?.level).toBe('imminent')
  })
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
