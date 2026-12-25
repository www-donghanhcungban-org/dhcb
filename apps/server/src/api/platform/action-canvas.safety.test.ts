// "Tạo sơ đồ từ mục tiêu" đi qua lớp nhận biết khủng hoảng trước khi gọi AI (đặc tả mục ⑦ của
// docs/specs/2026-10-11-ban-dong-hanh-gd1-stream-an-toan.md). Dùng lớp THẬT, chỉ giả phần gọi mạng.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const blocked = vi.hoisted(() => ({ bucket: '' }))
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  checkRateLimit: async (_k: string, _n: number, bucket: string) => bucket !== blocked.bucket,
  validateAuth: async () => ({ userId: '11111111-1111-4111-8111-111111111111' }),
  logSecurityEvent: () => {},
}))
const lock = vi.hoisted(() => ({ acquire: vi.fn(), release: vi.fn() }))
vi.mock('@dhcb/core-db/featureState', () => ({
  getFeatureState: async () => null,
  setFeatureState: vi.fn(),
  tryAcquireFeatureLock: lock.acquire,
  releaseFeatureLock: lock.release,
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

import handler from './action-canvas.js'
import { GOAL_DECOMPOSITION_SYSTEM } from '@dhcb/core-personal/actionCanvasPrompt'

const verdict = (risk: string, category = 'self_harm') => ({
  kind: 'success',
  text: JSON.stringify({ risk, category, reason: '' }),
  model: 'm',
  usage: null,
  latencyMs: 1,
})
const PLAN = JSON.stringify({
  steps: ['s1', 's2', 's3'].map((key, i) => ({
    key,
    title: `Bước số ${i + 1}`,
    detail: 'Làm trong mười phút.',
    domain: 'general',
    dependsOn: [],
  })),
})
async function synth(goalPrompt: unknown) {
  const res = await handler(
    new Request('http://localhost/api/action-canvas?action=synthesize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ goalPrompt }),
    }),
  )
  return { status: res.status, data: await res.json() }
}
const DIRECT = 'em muốn chết'

let savedKey: string | undefined
beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY
  process.env.ANTHROPIC_API_KEY = 'k'
  blocked.bucket = ''
  vi.resetAllMocks()
  lock.acquire.mockResolvedValue('tok')
  lock.release.mockResolvedValue(undefined)
  consume.mockResolvedValue({ ok: true, day: 'D' })
  refund.mockResolvedValue(undefined)
  generate.mockResolvedValue(PLAN)
  classify.mockResolvedValue(verdict('none', 'none'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY
  else process.env.ANTHROPIC_API_KEY = savedKey
  vi.restoreAllMocks()
})

describe('/api/action-canvas?action=synthesize — lớp nhận biết khủng hoảng', () => {
  it('nguy cấp: 422 câu cố định + thẻ, không gọi AI lập kế hoạch, hoàn lượt một lần, nhả khoá', async () => {
    classify.mockResolvedValue(verdict('imminent'))
    const { status, data } = await synth('câu nói vòng')
    expect(status).toBe(422)
    expect(data.safety).toMatchObject({ level: 'imminent' })
    expect(data.message).toContain('111')
    expect(data.message).not.toContain('**')
    expect(generate).not.toHaveBeenCalled()
    expect(refund).toHaveBeenCalledOnce()
    expect(lock.release).toHaveBeenCalledOnce()
  })

  it('có dấu hiệu: vẫn có đề xuất + thẻ, prompt cấm bước gây hại, tính lượt', async () => {
    const { status, data } = await synth(DIRECT)
    expect(status).toBe(200)
    expect(data.proposal.nodes.length).toBeGreaterThan(1)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
    const { system } = generate.mock.calls[0]![0]
    expect(system.startsWith(GOAL_DECOMPOSITION_SYSTEM)).toBe(true)
    expect(system).toMatch(/không đề xuất bước nào có thể gây hại/i)
    expect(refund).not.toHaveBeenCalled()
  })

  it('mục tiêu thường: không có thẻ, prompt giữ nguyên từng chữ', async () => {
    const { data } = await synth('Đạt IELTS 6.5')
    expect(data.safety).toBeUndefined()
    expect(generate.mock.calls[0]![0].system).toBe(GOAL_DECOMPOSITION_SYSTEM)
  })

  it.each([
    ['AI không trả lời', () => generate.mockResolvedValue(null), 503],
    ['AI trả đầu ra hỏng', () => generate.mockResolvedValue('không phải JSON'), 502],
    ['lỗi máy chủ', () => generate.mockRejectedValue(new Error('nội bộ')), 500],
    ['hết lượt', () => consume.mockResolvedValue({ ok: false, message: 'Hết' }), 429],
    ['đang có lần tạo khác', () => lock.acquire.mockResolvedValue(null), 409],
    ['quá nhanh theo người dùng', () => (blocked.bucket = 'action-canvas-ai:user'), 429],
  ])('%s: phản hồi lỗi vẫn kèm thẻ', async (_name, arrange, expected) => {
    arrange()
    const { status, data } = await synth(DIRECT)
    expect(status).toBe(expected)
    expect(data.safety).toMatchObject({ level: 'concern', category: 'self_harm' })
    expect(JSON.stringify(data)).not.toContain('nội bộ')
  })

  it('phần bị cắt vì quá dài vẫn được kiểm, kể cả khi xuống dòng giữa cụm', async () => {
    const { data } = await synth('a '.repeat(200) + 'em muốn\nchết')
    expect(data.safety.level).toBe('concern')
  })

  it('sai khuôn: 400 như cũ, không trừ lượt, không gọi mô hình', async () => {
    expect((await synth({ a: 1 })).status).toBe(400)
    expect((await synth('a')).status).toBe(400)
    expect(consume).not.toHaveBeenCalled()
    expect(classify).not.toHaveBeenCalled()
  })
})
