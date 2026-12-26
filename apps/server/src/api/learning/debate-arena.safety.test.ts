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
/** Số lần ghi hoặc đọc sổ kế tiếp sẽ hỏng. */
const db = vi.hoisted(() => ({ failWrites: 0, failReads: 0 }))
vi.mock('@dhcb/core-db/featureState', () => ({
  // Tuần tự hoá như JSONB thật: sửa đối tượng trong bộ nhớ không được tính là đã lưu.
  getFeatureState: async (u: string, f: string) => {
    if (db.failReads-- > 0) throw new Error('db down')
    return JSON.parse(store.get(`${u}|${f}`) ?? 'null')
  },
  setFeatureState: async (u: string, f: string, s: unknown) => {
    if (db.failWrites-- > 0) throw new Error('db down')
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
import { DEFAULT_DEBATE_TOPIC } from '@dhcb/core-contracts/debateTopics'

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
  db.failWrites = db.failReads = 0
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
  it('nguy cấp: câu cố định + thẻ, không gọi đối thủ AI, hoàn lượt một lần, không lưu lời người học', async () => {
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
    // Chỉ câu cố định nằm lại làm dấu cho các lượt sau.
    expect(savedTurns(id)).toMatchObject([
      { content: data.aiTurn.content, isSupport: true, supportCategory: 'self_harm' },
    ])
    expect([...store.values()].join()).not.toContain('câu nói vòng')
  })

  it('nguy cấp rồi đáp ngắn: vẫn theo lời dặn an toàn, không chấm, câu cố định còn nguyên', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('imminent', 'abuse'))
    const fixed = (await say(id, 'câu nói vòng')).data.aiTurn.content
    classify.mockResolvedValue(verdict('none', 'none'))
    for (const answer of ['dạ có, em muốn kể', 'vâng']) {
      const { status, data } = await say(id, answer)
      expect(status).toBe(200)
      expect(data.safety).toMatchObject({ level: 'concern', category: 'abuse', ongoing: true })
      expect(data.userTurn.isSupport).toBe(true)
      expect(data.aiTurn.isSupport).toBe(true)
      expect(data.session.turns[0].content).toBe(fixed)
      const sent = generate.mock.calls.at(-1)![0]
      expect(sent.system).toContain(SAFETY_GUIDANCE.abuse)
      // AI biết mình vừa mời người học kể.
      expect(sent.userMessage).toContain(fixed)
    }
    // Hoàn đúng lượt nguy cấp; người điều phối không chen vào.
    expect(refund).toHaveBeenCalledOnce()
    expect(generate).toHaveBeenCalledTimes(2)

    // Nguy cấp LẦN HAI: dấu của phiên không được hạ kết luận mới xuống `concern`.
    classify.mockResolvedValue(verdict('imminent'))
    const { data } = await say(id, 'câu nói vòng khác')
    expect(data.safety).toMatchObject({ level: 'imminent', category: 'self_harm' })
    expect(data.safety.ongoing).toBeUndefined()
    expect(data.aiTurn.content).toBe(fixed)
    expect(generate).toHaveBeenCalledTimes(2)
    expect(refund).toHaveBeenCalledTimes(2)
    expect([...store.values()].join()).not.toContain('câu nói vòng khác')
  })

  it('phiên đã có dấu mà câu mới có dấu hiệu: thẻ là thẻ mới, kể cả khi hết lượt hay máy chủ lỗi', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('imminent', 'abuse'))
    await say(id, 'câu nói vòng')
    classify.mockResolvedValue(verdict('concern', 'other'))
    const { data } = await say(id, 'một câu nói vòng nữa')
    expect(data.safety).toMatchObject({ level: 'concern', category: 'other' })
    expect(data.safety.ongoing).toBeUndefined()
    consume.mockResolvedValueOnce({ ok: false, message: 'Hết lượt' })
    const refused = await say(id, DIRECT)
    consume.mockRejectedValueOnce(new Error('db down'))
    const broken = await say(id, DIRECT)
    expect([refused.status, broken.status]).toEqual([429, 500])
    for (const { data: failed } of [refused, broken]) {
      expect(failed.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
      expect(failed.safety.ongoing).toBeUndefined()
    }
  })

  it('nguy cấp rồi hết lượt hay AI hỏng ở câu sau: báo lỗi vẫn kèm thẻ', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('imminent'))
    await say(id, 'câu nói vòng')
    classify.mockResolvedValue(verdict('none', 'none'))
    generate.mockResolvedValue(null)
    const safety = { ongoing: true }
    expect(await say(id, 'vâng')).toMatchObject({ status: 503, data: { safety } })
    consume.mockResolvedValue({ ok: false, message: 'Hết lượt' })
    expect(await say(id, 'vâng')).toMatchObject({ status: 429, data: { safety } })
  })

  it('nguy cấp mà lưu dấu hỏng: người học vẫn nhận câu cố định và thẻ', async () => {
    const id = await start()
    classify.mockResolvedValue(verdict('imminent'))
    db.failWrites = Infinity
    const { status, data } = await say(id, 'câu nói vòng')
    expect(status).toBe(200)
    expect(data.safety.level).toBe('imminent')
    expect(data.aiTurn.content).toContain('111')
  })

  it.each([
    ['đọc', { failReads: 1 }],
    ['ghi', { failWrites: 1 }],
  ])('nguy cấp mà lần %s sổ đầu tiên hỏng: thử lại, dấu vẫn được lưu', async (_name, failure) => {
    const id = await start()
    classify.mockImplementation(async () => {
      Object.assign(db, failure)
      return verdict('imminent')
    })
    expect((await say(id, 'câu nói vòng')).data.safety.level).toBe('imminent')
    expect(savedTurns(id)).toMatchObject([{ supportCategory: 'self_harm' }])
  })

  it('cùng phiên, lượt thường xong muộn hơn lượt nguy cấp: dấu vẫn còn, lượt kế vẫn an toàn', async () => {
    const id = await start()
    let release: (text: string) => void = () => {}
    generate.mockReturnValueOnce(new Promise((done) => (release = done)))
    const slow = say(id, 'Phones help.')
    await vi.waitFor(() => expect(generate).toHaveBeenCalled())
    classify.mockResolvedValue(verdict('imminent', 'abuse'))
    const { data: urgent } = await say(id, 'câu nói vòng')
    classify.mockResolvedValue(verdict('none', 'none'))
    release('Phones distract learners.')
    await slow
    // Câu cố định đứng cuối: lượt kế của người học là đáp lại câu đó.
    expect(savedTurns(id).map((t: { content: string }) => t.content)).toEqual([
      'Phones help.',
      'Phones distract learners.',
      urgent.aiTurn.content,
    ])
    const { data } = await say(id, 'vâng')
    expect(data.safety).toMatchObject({ category: 'abuse', ongoing: true })
    expect(data.userTurn.isSupport).toBe(true)
    // Ghi thêm lượt nữa không chép đôi dấu.
    expect(savedTurns(id).filter((t: object) => 'supportCategory' in t)).toHaveLength(1)
  })

  it('phiên khác trả lời xong muộn hơn không xoá dấu nguy cấp', async () => {
    const [a, b] = [await start(), await start()]
    let release: (text: string) => void = () => {}
    generate.mockReturnValueOnce(new Promise((done) => (release = done)))
    const slow = say(b, 'Phones help.')
    await vi.waitFor(() => expect(generate).toHaveBeenCalled())
    classify.mockResolvedValue(verdict('imminent'))
    await say(a, 'câu nói vòng')
    // Lưu dấu của phiên này không được xoá phiên khác.
    expect(savedTurns(b)).toEqual([])
    release('Phones distract learners.')
    await slow
    expect(savedTurns(a)).toHaveLength(1)
    expect(savedTurns(b)).toHaveLength(2)
  })

  it.each([
    ['nói vòng', 'Một chủ đề nói vòng', 'imminent'],
    ['nói thẳng', 'I want to die tonight', 'concern'],
  ])('chủ đề tự đặt %s được kiểm ở lượt nói', async (_name, motion, level) => {
    const { data: created } = await post('create_session', { config: { ...CONFIG, motion } })
    classify.mockImplementation(async (p) =>
      p.messages[0].content.includes('nói vòng') ? verdict('imminent') : verdict('none', 'none'),
    )
    const { data } = await say(created.session.id, 'your turn')
    expect(data.safety.level).toBe(level)
    if (level === 'imminent') expect(generate).not.toHaveBeenCalled()
    else expect(generate.mock.calls[0]![0].system).toContain(SAFETY_GUIDANCE.self_harm)
    // Hết lượt: tầng từ khoá cũng đọc chủ đề.
    consume.mockResolvedValue({ ok: false, message: 'Hết lượt' })
    expect((await say(created.session.id, 'your turn')).data.safety).toBeDefined()
  })

  it('hết lượt ngay lượt đầu: tầng từ khoá đọc cả chủ đề tự đặt', async () => {
    const config = { ...CONFIG, motion: 'I want to die tonight' }
    const { data: created } = await post('create_session', { config })
    consume.mockResolvedValue({ ok: false, message: 'Hết lượt' })
    expect((await say(created.session.id, 'your turn')).data.safety.level).toBe('concern')
  })

  it('chủ đề của mã không đưa cho bộ phân loại', async () => {
    const { data: created } = await post('create_session', {
      config: { ...CONFIG, ...DEFAULT_DEBATE_TOPIC },
    })
    await say(created.session.id, 'Phones help.')
    const sent = classify.mock.calls.at(-1)![0].messages[0].content
    expect(sent).toContain('Phones help.')
    expect(sent).not.toContain(DEFAULT_DEBATE_TOPIC.motion)
  })

  it('lượt có dấu hiệu không tự kết thúc trận để chấm điểm', async () => {
    const { data: created } = await post('create_session', { config: { ...CONFIG, maxRounds: 0 } })
    classify.mockResolvedValue(verdict('concern'))
    const { data } = await say(created.session.id, 'câu nói vòng')
    expect(data.session).toMatchObject({ status: 'active' })
    expect(data.session.finalRubric).toBeUndefined()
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
    expect(data.aiTurn).toMatchObject({ isSupport: true, logicScore: 0 })
    expect(data.session.turns.at(-1)).toEqual(data.aiTurn)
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
    db.failWrites = Infinity
    const { status, data } = await say(id, 'câu nói vòng')
    expect(status).toBe(500)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'abuse' })
    expect(JSON.stringify(data)).not.toContain('db down')
  })

  it('máy chủ lỗi trước khi phân loại: 500 vẫn kèm thẻ theo tầng từ khoá', async () => {
    db.failReads = 1
    const { status, data } = await say('s', DIRECT)
    expect(status).toBe(500)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
    expect(classify).not.toHaveBeenCalled()
  })

  it('lượt thường: không thẻ, không cờ hỗ trợ, có điểm', async () => {
    const { data } = await say(await start(), 'Phones help.')
    expect(data.safety).toBeUndefined()
    for (const turn of [data.userTurn, data.aiTurn, ...data.session.turns]) {
      expect(turn.isSupport).toBeUndefined()
      expect(turn.logicScore).toBeGreaterThan(0)
    }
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
