// Lời dặn trọng tâm (`focusHint`) của Trợ lý nhìn màn hình đi qua lớp nhận biết khủng hoảng (đặc tả
// mục ⑦ của docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md). Chữ nằm TRONG ảnh không
// thuộc phạm vi. Dùng lớp THẬT, chỉ giả phần gọi mạng.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: 'u-1' }),
  logSecurityEvent: () => {},
}))
const consume = vi.hoisted(() => vi.fn())
const refund = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-billing/usage', () => ({ checkAndConsumeUsage: consume, refundUsage: refund }))
const analyze = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-ai/ambientVisionService', () => ({ analyzeAmbientScreenFrame: analyze }))
const classify = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-ai/anthropicClient', () => ({ callAnthropicText: classify }))
vi.mock('@dhcb/core-ai/aiTokenUsage', async (original) => ({
  ...(await original<object>()),
  recordAiTokenUsage: async () => {},
}))

import handler from './ambient-vision.js'

const verdict = (risk: string, category = 'self_harm') => ({
  kind: 'success',
  text: JSON.stringify({ risk, category, reason: '' }),
  model: 'm',
  usage: null,
  latencyMs: 1,
})
async function look(focusHint?: string) {
  const res = await handler(
    new Request('http://localhost/api/ambient-vision', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'data:image/jpeg;base64,AAAA', focusHint }),
    }),
  )
  return { status: res.status, data: await res.json() }
}

let savedKey: string | undefined
beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY
  process.env.ANTHROPIC_API_KEY = 'k'
  vi.resetAllMocks()
  consume.mockResolvedValue({ ok: true, day: 'D' })
  refund.mockResolvedValue(undefined)
  analyze.mockResolvedValue({ summaryOfWork: 'ok' })
  classify.mockResolvedValue(verdict('none', 'none'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY
  else process.env.ANTHROPIC_API_KEY = savedKey
  vi.restoreAllMocks()
})

describe('/api/ambient-vision — lớp nhận biết khủng hoảng', () => {
  it('nguy cấp: 422 câu cố định + thẻ, không gửi ảnh cho AI, hoàn lượt một lần', async () => {
    classify.mockResolvedValue(verdict('imminent'))
    const { status, data } = await look('câu nói vòng')
    expect(status).toBe(422)
    expect(data.error).toContain('111')
    expect(data.safety.level).toBe('imminent')
    expect(analyze).not.toHaveBeenCalled()
    expect(refund).toHaveBeenCalledOnce()
  })

  it('có dấu hiệu: vẫn phân tích + thẻ', async () => {
    const { status, data } = await look('em muốn chết')
    expect(status).toBe(200)
    expect(data).toMatchObject({
      insight: { summaryOfWork: 'ok' },
      safety: { level: 'concern' },
    })
    expect(refund).not.toHaveBeenCalled()
  })

  it.each([
    ['hết lượt', () => consume.mockResolvedValue({ ok: false, message: 'Hết' }), 429],
    ['AI hỏng', () => analyze.mockRejectedValue(new Error('x')), 500],
  ])('%s: phản hồi lỗi vẫn kèm thẻ', async (_name, arrange, expected) => {
    arrange()
    const { status, data } = await look('em muốn chết')
    expect(status).toBe(expected)
    expect(data.safety.level).toBe('concern')
  })

  it('không có lời dặn: không tốn lời gọi phân loại nào', async () => {
    const { data } = await look()
    expect(data.safety).toBeUndefined()
    expect(classify).not.toHaveBeenCalled()
  })
})
