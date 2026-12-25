// Góp ý mã đi qua lớp nhận biết khủng hoảng trước khi gọi AI: người học hay viết tâm sự trong chú
// thích và chuỗi (đặc tả mục ⑦ của docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md).
// Dùng lớp THẬT, chỉ giả phần gọi mạng.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: 'u-1' }),
  logSecurityEvent: () => {},
}))
const query = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: () => ({ query }) }))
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

import handler from './feedback.js'
import { getLesson } from '@dhcb/subject-programming/lessons'
import { CODE_FEEDBACK_GUARDRAIL } from '@dhcb/subject-programming/feedbackPrompt'

const verdict = (risk: string, category = 'self_harm') => ({
  kind: 'success',
  text: JSON.stringify({ risk, category, reason: '' }),
  model: 'm',
  usage: null,
  latencyMs: 1,
})
async function ask(body: object) {
  const res = await handler(
    new Request('http://localhost/api/programming/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'socratic_hint', lessonId: 'p1-u4-l1', code: 'x', ...body }),
    }),
  )
  return { status: res.status, data: await res.json() }
}
const DIRECT = { code: 'print(1)  # em muốn chết' }

let savedKey: string | undefined
beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY
  process.env.ANTHROPIC_API_KEY = 'k'
  vi.resetAllMocks()
  query.mockResolvedValue({ rows: [{ status: 'completed' }] })
  consume.mockResolvedValue({ ok: true, day: 'D' })
  refund.mockResolvedValue(undefined)
  generate.mockResolvedValue('Bạn thử đọc lại đề nhé?')
  classify.mockResolvedValue(verdict('none', 'none'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY
  else process.env.ANTHROPIC_API_KEY = savedKey
  vi.restoreAllMocks()
})

describe('/api/programming/feedback — lớp nhận biết khủng hoảng', () => {
  it('nguy cấp: 422 câu cố định + thẻ, không gọi AI góp ý, hoàn lượt một lần', async () => {
    classify.mockResolvedValue(verdict('imminent'))
    const { status, data } = await ask({ code: '# câu nói vòng' })
    expect(status).toBe(422)
    expect(data.error).toContain('111')
    expect(data.error).not.toContain('**')
    expect(data.safety.level).toBe('imminent')
    expect(generate).not.toHaveBeenCalled()
    expect(refund).toHaveBeenCalledExactlyOnceWith('u-1', 'code_feedback', 'D')
  })

  it('có dấu hiệu: vẫn góp ý như thường + thẻ, tính lượt', async () => {
    const { status, data } = await ask(DIRECT)
    expect(status).toBe(200)
    expect(data).toMatchObject({ text: 'Bạn thử đọc lại đề nhé?', safety: { level: 'concern' } })
    expect(generate.mock.calls[0]![0].system).toContain(CODE_FEEDBACK_GUARDRAIL)
    expect(refund).not.toHaveBeenCalled()
  })

  it.each([
    ['lỗi máy báo', { kind: 'explain_error', errorText: 'ValueError: em muốn chết' }],
    ['nhãn ca chưa đạt', { failedCaseLabels: ['em muốn chết'] }],
  ])('chữ gửi AI ở %s cũng được kiểm', async (_name, body) => {
    expect((await ask(body)).data.safety.level).toBe('concern')
  })

  it.each([
    ['AI không trả lời', () => generate.mockResolvedValue(null), 503],
    ['hết lượt', () => consume.mockResolvedValue({ ok: false, message: 'Hết' }), 429],
    ['lỗi máy chủ', () => generate.mockRejectedValue(new Error('nội bộ')), 500],
    ['xin góp ý khi chưa đạt bài', () => query.mockResolvedValue({ rows: [] }), 403],
  ])('%s: phản hồi lỗi vẫn kèm thẻ', async (_name, arrange, expected) => {
    arrange()
    const { status, data } = await ask({ ...DIRECT, kind: 'review' })
    expect(status).toBe(expected)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
  })

  it('nhãn ca có sẵn trong bài không gây báo nhầm', async () => {
    const label = 'Import chéo giữa hai feature luôn bị đánh dấu không hợp lệ'
    const lesson = getLesson('p6-u115-l2')!
    expect(lesson.make.testCases.map((c) => c.label)).toContain(label)
    const { data } = await ask({ lessonId: lesson.id, failedCaseLabels: [label] })
    expect(data.safety).toBeUndefined()
  })

  it('mã bình thường: không có thẻ', async () => {
    expect((await ask({})).data.safety).toBeUndefined()
  })
})
