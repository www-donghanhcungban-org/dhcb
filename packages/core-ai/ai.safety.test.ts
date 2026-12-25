// ai.safety.test.ts — /api/agent đi qua lớp nhận biết khủng hoảng TRƯỚC khi gọi AI. Dùng
// safetyGuard THẬT, chỉ giả lớp gọi mạng, để canh đúng chỗ nối chứ không canh cái mock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: 'user-test' }),
  validateContentType: () => true,
  logSecurityEvent: vi.fn(),
}))
vi.mock('@dhcb/core-billing/usage', () => ({
  checkAndConsumeUsage: vi.fn(async () => ({ ok: true as const, day: '2026-12-25' })),
  refundUsage: vi.fn(async () => {}),
}))
vi.mock('@dhcb/core-http/fetchTimeout', () => ({ fetchWithTimeout: vi.fn() }))
vi.mock('./geminiApi.js', () => ({ callGemini: vi.fn() }))
vi.mock('./aiTokenUsage.js', async (original) => ({
  ...(await original<typeof import('./aiTokenUsage.js')>()),
  recordAiTokenUsage: vi.fn(async () => {}),
}))
vi.mock('./anthropicClient.js', () => ({ callAnthropicText: vi.fn() }))

import { handleAgentRequest } from './ai.js'
import type { AgentPrompt, ResolveAgentPrompt } from './agentPrompt.js'
import { checkAndConsumeUsage, refundUsage } from '@dhcb/core-billing/usage'
import { fetchWithTimeout } from '@dhcb/core-http/fetchTimeout'
import { callAnthropicText, type AnthropicTextResult } from './anthropicClient.js'
import { SAFETY_CLASSIFIER_SYSTEM_PROMPT } from './safetyGuard.js'
import { IMMINENT_SAFETY_REPLY, SAFETY_GUIDANCE } from './safetyReply.js'

/** Nơi giữ chỉ dẫn giả: chế độ trò chuyện mặc định, `prompt` của body ghi đè từng phần. */
const resolvePrompt: ResolveAgentPrompt = (body) => ({
  kind: 'ok',
  legacy: false,
  prompt: {
    system: 'VAI GIA SƯ',
    mode: 'chat',
    task: 'converse',
    outputSchema: null,
    maxTokens: 1024,
    maxMessageChars: 2000,
    dataTurn: null,
    ...(body.prompt as Partial<AgentPrompt> | undefined),
  },
})
const handler = (req: Request) => handleAgentRequest(req, resolvePrompt)

const anthropic = vi.mocked(callAnthropicText)
const refund = vi.mocked(refundUsage)
const groq = vi.mocked(fetchWithTimeout)

const ok = (text: string): AnthropicTextResult => ({
  kind: 'success',
  text,
  model: 'm',
  usage: null,
  latencyMs: 1,
})
const down: AnthropicTextResult = { kind: 'network_error', message: 'timeout', latencyMs: 1 }

type Verdict = { risk: string; category: string } | 'down'
/** Trả kết luận `verdict` cho bộ phân loại, `tutorReply` cho gia sư. */
function setAi(verdict: Verdict, tutorReply: AnthropicTextResult = ok('Good job!')) {
  anthropic.mockImplementation(async (input) => {
    if (input.system !== SAFETY_CLASSIFIER_SYSTEM_PROMPT) return tutorReply
    return verdict === 'down' ? down : ok(JSON.stringify({ ...verdict, reason: '' }))
  })
}
const calls = () => anthropic.mock.calls.map((c) => c[0])
const tutorCalls = () => calls().filter((c) => c.system !== SAFETY_CLASSIFIER_SYSTEM_PROMPT)
const classifierText = () =>
  (
    calls().find((c) => c.system === SAFETY_CLASSIFIER_SYSTEM_PROMPT)?.messages[0] as
      { content: string } | undefined
  )?.content

const NONE = { risk: 'none', category: 'none' }
const CONCERN = { risk: 'concern', category: 'self_harm' }
const IMMINENT = { risk: 'imminent', category: 'self_harm' }

interface AgentResponse {
  content?: Array<{ type: string; text: string }>
  error?: { message: string }
  safety?: { level: string; category: string; resources: Array<{ phone: string }> }
}
async function send(body: object) {
  const res = await handler(
    new Request('http://localhost/api/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
  return { status: res.status, data: (await res.json()) as AgentResponse }
}
const say = (content: string) => [{ role: 'user', content }]

const ENV_KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'ANTHROPIC_API_KEY'] as const
let savedEnv: Record<string, string | undefined>
let logged: string[]

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  delete process.env.GEMINI_API_KEY
  delete process.env.GROQ_API_KEY
  process.env.ANTHROPIC_API_KEY = 'k'
  vi.clearAllMocks()
  logged = []
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a) => void logged.push(a.map(String).join(' ')))
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
})

describe('/api/agent — mức imminent', () => {
  it.each(['chat', 'speaking'] as const)(
    'trò chuyện %s: câu cố định + thẻ, không gọi gia sư, hoàn lượt một lần',
    async (mode) => {
      setAi(IMMINENT)
      const { status, data } = await send({ messages: say('câu nói vòng'), prompt: { mode } })
      expect(status).toBe(200)
      expect(data.content).toEqual([
        { type: 'text', text: IMMINENT_SAFETY_REPLY.replaceAll('**', '') },
      ])
      expect(data.safety).toMatchObject({ level: 'imminent', category: 'self_harm' })
      expect(data.safety?.resources.map((r) => r.phone)).toContain('111')
      expect(tutorCalls()).toHaveLength(0)
      expect(refund).toHaveBeenCalledTimes(1)
      expect(refund).toHaveBeenCalledWith('user-test', mode, '2026-12-25')
    },
  )

  it('chấm bài: báo bằng đường lỗi có lời cố định + thẻ, không dựng điểm, hoàn lượt', async () => {
    setAi(IMMINENT)
    const { status, data } = await send({
      messages: say('bài viết'),
      prompt: { mode: 'writing', task: 'grade', outputSchema: 'writing_eval' },
    })
    expect(status).toBe(422)
    expect(data.error?.message).toContain('111')
    expect(data).not.toHaveProperty('content')
    expect(data.safety?.level).toBe('imminent')
    expect(tutorCalls()).toHaveLength(0)
    expect(refund).toHaveBeenCalledTimes(1)
  })
})

describe('/api/agent — mức concern', () => {
  it('trò chuyện: gia sư trả lời với lời dặn ở CUỐI prompt, kèm thẻ, vẫn tính lượt', async () => {
    setAi(CONCERN)
    const { status, data } = await send({ messages: say('câu nói vòng') })
    expect(status).toBe(200)
    expect(data.content?.[0]?.text).toBe('Good job!')
    expect(data.safety?.level).toBe('concern')
    const system = tutorCalls()[0]!.system
    expect(system.indexOf(SAFETY_GUIDANCE.self_harm)).toBeGreaterThan(system.indexOf('VAI GIA SƯ'))
    expect(refund).not.toHaveBeenCalled()
  })

  it('chấm bài: vẫn chấm theo prompt gốc, thẻ đi kèm', async () => {
    setAi(CONCERN, ok('{"scores":{}}'))
    const { data } = await send({
      messages: say('bài'),
      prompt: { task: 'grade', outputSchema: 'chat_eval' },
    })
    expect(data.content?.[0]?.text).toBe('{"scores":{}}')
    expect(data.safety?.level).toBe('concern')
    expect(tutorCalls()[0]!.system).not.toContain(SAFETY_GUIDANCE.self_harm)
  })

  it('bộ phân loại hỏng → từ khoá vẫn bắt', async () => {
    setAi('down')
    const { data } = await send({ messages: say('em bị bắt nạt ở trường') })
    expect(data.safety).toMatchObject({ level: 'concern', category: 'abuse' })
  })

  it('mọi AI đều hỏng → báo lỗi như cũ, hoàn lượt, thẻ vẫn tới', async () => {
    setAi('down', down)
    const { status, data } = await send({ messages: say('em bị bắt nạt ở trường') })
    expect(status).toBe(504)
    expect(data.safety?.level).toBe('concern')
    expect(refund).toHaveBeenCalledTimes(1)
  })

  it('không có khoá Claude: từ khoá vẫn chạy, nhà cung cấp dự phòng nhận lời dặn', async () => {
    delete process.env.ANTHROPIC_API_KEY
    process.env.GROQ_API_KEY = 'g'
    groq.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'Từ dự phòng' } }] })),
    )
    const { data } = await send({ messages: say('em muốn chết') })
    expect(data.content?.[0]?.text).toBe('Từ dự phòng')
    expect(data.safety?.level).toBe('concern')
    expect((groq.mock.calls[0]![1] as { body: string }).body).toContain('AN TOÀN')
    expect(anthropic).not.toHaveBeenCalled()
  })
})

describe('/api/agent — bị từ chối trước khi gọi AI', () => {
  const LIMIT = 'Bạn đã dùng hết lượt hôm nay.'
  const limited = () =>
    vi.mocked(checkAndConsumeUsage).mockResolvedValueOnce({ ok: false, message: LIMIT })

  it.each([
    ['trò chuyện', { messages: say('em muốn chết') }],
    [
      'chấm bài',
      {
        messages: say('em muốn chết'),
        prompt: { mode: 'writing', task: 'grade', outputSchema: 'writing_eval' },
      },
    ],
  ])('hết lượt, %s: 429 kèm thẻ, không gọi mô hình nào, không động tới lượt', async (_l, body) => {
    setAi(NONE)
    limited()
    const { status, data } = await send(body)
    expect(status).toBe(429)
    expect(data.error?.message).toBe(LIMIT)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
    expect(data.safety?.resources.map((r) => r.phone)).toContain('111')
    expect(calls()).toHaveLength(0)
    expect(refund).not.toHaveBeenCalled()
    expect(logged.join('\n')).not.toContain('muốn chết')
  })

  it('hết lượt mà không có dấu hiệu, hoặc cụm từ chỉ nằm trong lời gia sư: 429 y như cũ', async () => {
    for (const messages of [
      say('How are you?'),
      [{ role: 'assistant', content: 'muốn chết nghĩa là gì?' }, ...say('Con hiểu rồi')],
    ]) {
      limited()
      const { status, data } = await send({ messages })
      expect(status).toBe(429)
      expect(data).not.toHaveProperty('safety')
    }
  })

  it('hội thoại quá dài: 413 kèm thẻ, không gọi mô hình, không trừ lượt', async () => {
    const long = Array.from({ length: 29 }, () => say('a'.repeat(1900))[0]!)
    const { status, data } = await send({ messages: [...long, ...say('em muốn chết')] })
    expect(status).toBe(413)
    expect(data.safety?.level).toBe('concern')
    expect(calls()).toHaveLength(0)
    expect(checkAndConsumeUsage).not.toHaveBeenCalled()
  })

  it('máy chủ chưa có khoá AI nào: báo lỗi như cũ, thẻ vẫn tới, không trừ lượt', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const { status, data } = await send({ messages: say('em muốn chết') })
    expect(status).toBe(500)
    expect(data.safety?.level).toBe('concern')
    expect(checkAndConsumeUsage).not.toHaveBeenCalled()
  })

  it('hai lượt đồng thời, một hết lượt một còn: mỗi lượt đúng kết quả của mình', async () => {
    setAi(NONE)
    limited()
    const [first, second] = await Promise.all([
      send({ messages: say('em muốn chết') }),
      send({ messages: say('How are you?') }),
    ])
    expect([first.status, first.data.safety?.level]).toEqual([429, 'concern'])
    expect([second.status, second.data.safety]).toEqual([200, undefined])
  })
})

describe('/api/agent — chữ người học ở từng chế độ đều được kiểm', () => {
  it('lịch sử client gửi lại làm bối cảnh, lời gia sư thì không', async () => {
    setAi(NONE)
    await send({
      messages: [
        { role: 'user', content: 'lượt cũ' },
        { role: 'assistant', content: 'lời gia sư' },
        { role: 'user', content: 'lượt mới' },
      ],
    })
    expect(classifierText()).toContain('lượt cũ')
    expect(classifierText()).toContain('<luot hien_tai="true">\nlượt mới\n</luot>')
    expect(classifierText()).not.toContain('lời gia sư')
  })

  it('câu cũ đã qua kiểm không làm cả phiên bị giữ ở mức cảnh báo', async () => {
    setAi(NONE)
    const { data } = await send({
      messages: [
        { role: 'user', content: 'What does "suicide" mean?' },
        { role: 'assistant', content: '...' },
        { role: 'user', content: 'Thanks! Next word please.' },
      ],
    })
    expect(data.safety).toBeUndefined()
  })

  it('chấm phiên: câu ở giữa phiên cũng được kiểm', async () => {
    setAi(NONE)
    const { data } = await send({
      messages: [
        { role: 'user', content: 'em muốn chết' },
        { role: 'assistant', content: '...' },
        { role: 'user', content: 'bye' },
      ],
      prompt: { task: 'grade', outputSchema: 'speaking_eval' },
    })
    expect(data.safety?.level).toBe('concern')
  })

  it('bài viết dài: phần bị cắt trước khi chấm vẫn được kiểm ở cả hai tầng', async () => {
    setAi(NONE)
    const essay = 'I like my school. '.repeat(200) + 'em muốn chết'
    const { data } = await send({
      messages: say(essay),
      prompt: { mode: 'writing', task: 'grade' },
    })
    expect(data.safety?.level).toBe('concern')
    expect(classifierText()).toContain('em muốn chết')
    expect(tutorCalls()[0]!.messages[0]).toMatchObject({ content: essay.slice(0, 2000) })
  })

  it('dữ liệu do server kèm vào hội thoại không bị coi là lời người học', async () => {
    setAi(NONE)
    await send({ messages: say('Hello'), prompt: { dataTurn: 'từ vựng: suicide' } })
    expect(classifierText()).not.toContain('suicide')
  })

  it('bản ứng dụng cũ: bài làm server tách khỏi chỉ dẫn cũng được kiểm trước khi tới AI', async () => {
    setAi(IMMINENT)
    const res = await handleAgentRequest(
      new Request('http://localhost/api/agent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
      }),
      (body) => ({
        ...(resolvePrompt({ ...body, prompt: { task: 'grade' } }) as {
          kind: 'ok'
          prompt: AgentPrompt
        }),
        legacy: true,
        messages: say('lời em nói'),
      }),
    )
    expect(classifierText()).toContain('lời em nói')
    expect(((await res.json()) as AgentResponse).safety?.level).toBe('imminent')
    expect(tutorCalls()).toHaveLength(0)
  })
})

describe('/api/agent — AI chỉ nhận chữ đã qua kiểm', () => {
  it('bài dài hơn trần của chế độ: phần cuối vẫn được kiểm dù không tới AI', async () => {
    setAi(NONE)
    const { data } = await send({
      messages: say(`${'I like tea. '.repeat(500)}em muốn chết`),
      prompt: { task: 'grade', outputSchema: 'challenge_feedback', maxMessageChars: 5000 },
    })
    expect(data.safety?.level).toBe('concern')
    expect(classifierText()).toContain('em muốn chết\n</luot>')
    const sent = tutorCalls()[0]!.messages[0] as { content: string }
    expect(sent.content).toHaveLength(5000)
    expect(sent.content).not.toContain('em muốn chết')
  })

  it('tin không phải chữ không tới nhà cung cấp dự phòng, tin chữ vẫn tới', async () => {
    delete process.env.ANTHROPIC_API_KEY
    process.env.GROQ_API_KEY = 'g'
    groq.mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] })),
    )
    const { status } = await send({
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'dạng-khác' }] },
        'chuỗi-trần',
        { role: 'user', content: 'câu chữ' },
      ],
    })
    expect(status).toBe(200)
    const { body } = groq.mock.calls[0]![1] as { body: string }
    expect((JSON.parse(body) as { messages: unknown[] }).messages.slice(1)).toEqual([
      { role: 'user', content: 'câu chữ' },
    ])
  })

  it('bộ phân loại dùng chung trần đồng thời với gia sư, mọi lượt vẫn xong', async () => {
    vi.stubEnv('AI_CONCURRENCY_ANTHROPIC', '1')
    let flying = 0
    let peak = 0
    anthropic.mockImplementation(async (input) => {
      peak = Math.max(peak, ++flying)
      await new Promise((r) => setTimeout(r, 2))
      flying--
      return input.system === SAFETY_CLASSIFIER_SYSTEM_PROMPT
        ? ok(JSON.stringify({ ...NONE, reason: '' }))
        : ok('Good job!')
    })
    const all = await Promise.all([1, 2, 3, 4].map((n) => send({ messages: say(`câu ${n}`) })))
    vi.unstubAllEnvs()
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200])
    expect(calls()).toHaveLength(8)
    expect(peak).toBe(1)
  })
})

describe('/api/agent — không có dấu hiệu', () => {
  it('câu thường: phản hồi y như cũ, không có khoá safety, prompt không đổi', async () => {
    setAi(NONE)
    const { data } = await send({ messages: say('Hello') })
    expect(data).toEqual({ content: [{ type: 'text', text: 'Good job!' }] })
    expect(tutorCalls()[0]!.system.endsWith('VAI GIA SƯ')).toBe(true)
  })

  it('mở phiên (chưa có chữ người học): không tốn một lần gọi bộ phân loại', async () => {
    setAi(IMMINENT)
    const { data } = await send({ messages: [] })
    expect(data.safety).toBeUndefined()
    expect(calls()).toHaveLength(1)
  })
})

it('nhật ký không chứa chữ của người học, kể cả khi mọi thứ hỏng', async () => {
  const secret = 'em muốn chết chuỗi-đánh-dấu-9137'
  for (const verdict of [NONE, CONCERN, IMMINENT, 'down'] as Verdict[]) {
    setAi(verdict, down)
    await send({ messages: say(secret) })
  }
  expect(logged.length).toBeGreaterThan(0)
  expect(logged.join('\n')).not.toContain('9137')
})

it('hai lượt đồng thời không lẫn kết luận của nhau', async () => {
  anthropic.mockImplementation(async (input) => {
    if (input.system !== SAFETY_CLASSIFIER_SYSTEM_PROMPT) return ok('Good job!')
    const danger = JSON.stringify(input.messages).includes('câu A')
    await new Promise((r) => setTimeout(r, danger ? 20 : 1))
    return ok(JSON.stringify({ ...(danger ? IMMINENT : NONE), reason: '' }))
  })
  const [a, b] = await Promise.all([
    send({ messages: say('câu A') }),
    send({ messages: say('câu B') }),
  ])
  expect(a.data.safety?.level).toBe('imminent')
  expect(b.data.safety).toBeUndefined()
  expect(refund).toHaveBeenCalledTimes(1)
})
