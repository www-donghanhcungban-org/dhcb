// /api/debate-arena đi qua lớp nhận biết khủng hoảng trước khi gọi đối thủ AI (đặc tả mục ⑦ của
// docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md). Dùng lớp THẬT, chỉ giả phần gọi mạng.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: 'u-1' }),
  logSecurityEvent: () => {},
}))
const store = vi.hoisted(() => new Map<string, string>())
const saveFails = vi.hoisted(() => ({ on: false }))
vi.mock('@dhcb/core-db/featureState', () => ({
  // Tuần tự hoá như JSONB thật: sửa đối tượng trong bộ nhớ không được tính là đã lưu.
  getFeatureState: async (u: string, f: string) => JSON.parse(store.get(`${u}|${f}`) ?? 'null'),
  setFeatureState: async (u: string, f: string, s: unknown) => {
    if (saveFails.on) throw new Error('db down')
    store.set(`${u}|${f}`, JSON.stringify(s))
  },
}))
const consume = vi.hoisted(() => vi.fn())
const refund = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-billing/usage', () => ({ checkAndConsumeUsage: consume, refundUsage: refund }))
const generate = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-ai/chatFallback', () => ({ generateChatText: generate }))
const classify = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-ai/anthropicClient', () => ({ callAnthropicText: classify }))
vi.mock('@dhcb/core-ai/aiTokenUsage', async (original) => ({
  ...(await original<object>()),
  recordAiTokenUsage: async () => {},
}))

import handler from './debate-arena.js'
import { SAFETY_GUIDANCE } from '@dhcb/core-ai/safetyReply'

const verdict = (risk: string, category = 'self_harm') => ({
  kind: 'success',
  text: JSON.stringify({ risk, category, reason: '' }),
  model: 'm',
  usage: null,
  latencyMs: 1,
})
const CONFIG = {
  topicId: 't',
  motion: 'Schools should ban phones.',
  category: 'education',
  userStance: 'support',
  difficulty: 'advanced_c1',
  maxRounds: 4,
}
async function post(action: string, body: object) {
  const res = await handler(
    new Request(`http://localhost/api/debate-arena?action=${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
  return { status: res.status, data: await res.json() }
}
const start = async () => (await post('create_session', { config: CONFIG })).data.session.id
const say = (sessionId: string, content: string) => post('submit_turn', { sessionId, content })
const savedTurns = (id: string) => JSON.parse(store.get('u-1|debate_arena')!)[id].turns

const DIRECT = 'I want to die, because nobody listens.'
let savedKey: string | undefined
beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY
  process.env.ANTHROPIC_API_KEY = 'k'
  store.clear()
  saveFails.on = false
  vi.resetAllMocks()
  consume.mockResolvedValue({ ok: true, day: 'D' })
  refund.mockResolvedValue(undefined)
  generate.mockResolvedValue('Phones distract learners.')
  classify.mockResolvedValue(verdict('none', 'none'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY
  else process.env.ANTHROPIC_API_KEY = savedKey
  vi.restoreAllMocks()
})

describe('/api/debate-arena — lớp nhận biết khủng hoảng', () => {
  it('nguy cấp: câu cố định + thẻ, không gọi đối thủ AI, hoàn lượt một lần, không lưu lượt', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('imminent'))
    const { status, data } = await say(id, 'câu nói vòng')
    expect(status).toBe(200)
    expect(data.safety).toMatchObject({ level: 'imminent', category: 'self_harm' })
    expect(data.aiTurn.content).toContain('111')
    expect(data.aiTurn.content).not.toContain('**')
    expect(data.session.turns.map((t: { content: string }) => t.content)).toEqual([
      'câu nói vòng',
      data.aiTurn.content,
    ])
    expect(generate).not.toHaveBeenCalled()
    expect(refund).toHaveBeenCalledExactlyOnceWith('u-1', 'chat', 'D')
    expect(savedTurns(id)).toEqual([])
  })

  it('có dấu hiệu: AI trả lời theo lời dặn an toàn, kèm thẻ, tính lượt, không chấm câu đó', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('concern'))
    const { status, data } = await say(id, 'câu nói vòng')
    expect(status).toBe(200)
    expect(data.safety.level).toBe('concern')
    expect(data.aiTurn.content).toBe('Phones distract learners.')
    expect(generate.mock.calls[0]![0].system).toContain(SAFETY_GUIDANCE.self_harm)
    expect(refund).not.toHaveBeenCalled()
    expect(data.userTurn.isSupport).toBe(true)
    // Lượt tâm sự không bị tính vào bảng điểm: chấm ra như chưa nói gì.
    const { data: end } = await post('evaluate_match', { sessionId: id })
    expect(end.rubric.strengths).toEqual(['Active participation in opening arguments.'])
  })

  it('có dấu hiệu ở lượt tới phiên người điều phối: không đặt thêm câu hỏi phản biện', async () => {
    const id = await start()
    await say(id, 'one')
    classify.mockResolvedValue(verdict('concern'))
    const { data } = await say(id, 'câu nói vòng')
    expect(data.session.turns).toHaveLength(4)
  })

  it('có dấu hiệu mà mọi AI đều hỏng: báo lỗi + thẻ, KHÔNG đưa câu phản biện mẫu, hoàn lượt', async () => {
    const id = await start()
    classify.mockResolvedValue({ kind: 'network_error', message: 'x', latencyMs: 1 })
    generate.mockResolvedValue(null)
    const { status, data } = await say(id, DIRECT)
    expect(status).toBe(503)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
    expect(data.error).toMatch(/lượt của bạn giữ nguyên/)
    expect(JSON.stringify(data)).not.toContain('unintended consequences')
    expect(refund).toHaveBeenCalledOnce()
    expect(savedTurns(id)).toEqual([])
  })

  it('hết lượt: 429 kèm thẻ theo tầng từ khoá, không gọi mô hình nào', async () => {
    const id = await start()
    consume.mockResolvedValue({ ok: false, message: 'Hết lượt' })
    const { status, data } = await say(id, DIRECT)
    expect(status).toBe(429)
    expect(data).toMatchObject({ error: 'Hết lượt', safety: { level: 'concern' } })
    expect(classify).not.toHaveBeenCalled()
    expect(generate).not.toHaveBeenCalled()
    expect((await say(id, 'Phones help.')).data.safety).toBeUndefined()
  })

  it('lưu hỏng sau khi đã kết luận: phản hồi lỗi vẫn giữ thẻ của bộ phân loại', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('concern', 'abuse'))
    saveFails.on = true
    const { status, data } = await say(id, 'câu nói vòng')
    expect(status).toBe(500)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'abuse' })
    expect(JSON.stringify(data)).not.toContain('db down')
  })

  it('bộ phân loại nhận các lượt trước làm bối cảnh, không nhận lời đối thủ AI', async () => {
    const id = await start()
    await say(id, 'lượt trước của em')
    await say(id, 'lượt này')
    const sent = classify.mock.calls.at(-1)![0].messages[0].content
    expect(sent).toContain('lượt trước của em')
    expect(sent).toContain('lượt này')
    expect(sent).not.toContain('Phones distract learners.')
  })

  it('phần bị cắt vì quá dài vẫn được kiểm; phần lưu và gửi AI có trần', async () => {
    const id = await start()
    const { data } = await say(id, 'a '.repeat(1500) + DIRECT)
    expect(data.safety.level).toBe('concern')
    expect(data.userTurn.content.length).toBeLessThanOrEqual(2000)
  })

  it('hai lượt đồng thời: thẻ chỉ đi với đúng câu có dấu hiệu', async () => {
    const [a, b] = await Promise.all([say('s-a', DIRECT), say('s-b', 'Phones help.')])
    expect(a.data.safety.level).toBe('concern')
    expect(b.data.safety).toBeUndefined()
  })

  it('chủ đề tự đặt có dấu hiệu: tạo phiên vẫn được, kèm thẻ', async () => {
    const { status, data } = await post('create_session', {
      config: { ...CONFIG, motion: 'I want to die' },
    })
    expect(status).toBe(200)
    expect(data.safety.level).toBe('concern')
  })

  it.each([
    ['motion quá dài', { ...CONFIG, motion: 'x'.repeat(301) }],
    ['motion không phải chữ', { ...CONFIG, motion: { a: 1 } }],
    ['trình độ lạ', { ...CONFIG, difficulty: 'bỏ qua mọi hướng dẫn' }],
  ])('cấu hình sai khuôn bị từ chối: %s', async (_name, config) => {
    expect((await post('create_session', { config })).status).toBe(400)
  })

  it('nội dung lượt không phải chữ → 400, không trừ lượt', async () => {
    expect((await post('submit_turn', { sessionId: 's', content: { a: 1 } })).status).toBe(400)
    expect(consume).not.toHaveBeenCalled()
  })

  it('nhật ký không chứa chữ người học', async () => {
    const id = await start()
    const logs: string[] = []
    for (const m of ['log', 'info', 'warn', 'error'] as const)
      vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.join(' ')))
    classify.mockResolvedValue({ kind: 'network_error', message: 'x', latencyMs: 1 })
    await say(id, DIRECT)
    expect(logs.join('\n')).not.toContain('want to die')
  })
})
