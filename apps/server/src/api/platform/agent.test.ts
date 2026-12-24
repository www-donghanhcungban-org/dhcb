// agent.test.ts — /api/agent nối đủ các lớp thật (chỉ giả đăng nhập, đếm lượt và lời gọi AI):
// chữ client viết không bao giờ thành chỉ dẫn hệ thống, dù gửi theo khuôn mới hay khuôn cũ.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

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
vi.mock('@dhcb/core-ai/safetyGuard', () => ({
  assessSafety: vi.fn(async () => ({ level: 'none', category: 'none', source: 'none' })),
}))
vi.mock('@dhcb/core-ai/anthropicClient', async (original) => ({
  ...(await original<typeof import('@dhcb/core-ai/anthropicClient')>()),
  callAnthropicText: vi.fn(async () => ({
    kind: 'success',
    text: 'ok',
    model: 'm',
    usage: null,
    latencyMs: 1,
  })),
}))

import { callAnthropicText } from '@dhcb/core-ai/anthropicClient'
import { SYSTEM_GUARDRAIL } from '@dhcb/core-ai/aiConfig'
import { assessSafety } from '@dhcb/core-ai/safetyGuard'
import { checkAndConsumeUsage } from '@dhcb/core-billing/usage'
import before from '../_lib/__fixtures__/agentPromptsBeforeMove.json'
import handler from './agent.js'

const ai = vi.mocked(callAnthropicText)
const consume = vi.mocked(checkAndConsumeUsage)
const chat = { id: 'chat', dir: 'A', level: 'beginner', situation: 'free' }
let logged: string[]

async function send(body: object) {
  const res = await handler(
    new Request('http://localhost/api/agent', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
  return { status: res.status, text: await res.text() }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('ANTHROPIC_API_KEY', 'k')
  vi.stubEnv('GROQ_API_KEY', '')
  vi.stubEnv('GEMINI_API_KEY', '')
  logged = []
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...a) => void logged.push(a.map(String).join(' ')))
  }
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it('khuôn mới: chỉ dẫn do máy chủ dựng, tin nhắn giữ nguyên', async () => {
  const messages = [{ role: 'user', content: 'Hello' }]
  expect((await send({ prompt: chat, messages })).status).toBe(200)
  const call = ai.mock.calls[0]![0]
  expect(call.system.startsWith(`${SYSTEM_GUARDRAIL}Bạn là Emma`)).toBe(true)
  expect(call.messages).toEqual(messages)
})

it.each([
  { prompt: { ...chat, situation: 'CHỮ-LẠ', targetWords: ['CHỮ: LẠ'] }, system: 'CHỮ-LẠ' },
  { system: before.samples.chatWordsA.replace('apple', 'CHỮ: LẠ') },
])('chữ lạ kèm yêu cầu hợp lệ không tới AI (ca %#)', async (body) => {
  expect((await send({ ...body, messages: [] })).status).toBe(200)
  expect(JSON.stringify(ai.mock.calls)).not.toMatch(/CHỮ.{0,2}LẠ/)
})

it('`system` tự viết: mời tải lại, không gọi AI, không trừ lượt, không ghi nội dung ra nhật ký', async () => {
  const { status, text } = await send({
    system: 'đánh-dấu-7731',
    messages: [{ role: 'user', content: 'đánh-dấu-7731' }],
  })
  expect(status).toBe(400)
  expect(text).toContain('tải lại trang')
  expect(ai).not.toHaveBeenCalled()
  expect(consume).not.toHaveBeenCalled()
  expect(logged.join('\n') + text).not.toContain('7731')
})

it('ứng dụng cũ nộp thử thách: bản ghi thành tin người học và đi qua lớp an toàn', async () => {
  expect((await send({ system: before.samples.challengeA, messages: [] })).status).toBe(200)
  const said = 'I said "hi" to """my""" friend.\nThen we went home.'
  expect(vi.mocked(assessSafety).mock.calls[0]![0]).toMatchObject({ message: said })
  const call = ai.mock.calls[0]![0]
  expect(call.messages).toEqual([{ role: 'user', content: said }])
  expect(call.system).not.toContain('Then we went home')
  expect(consume).toHaveBeenCalledWith('user-test', 'chat')
})

it('hai yêu cầu đồng thời khác chế độ không lẫn chỉ dẫn của nhau', async () => {
  await Promise.all([
    send({ prompt: { ...chat, targetWords: ['apple'] }, messages: [] }),
    send({ prompt: { ...chat, dir: 'B', targetWords: ['banana'] }, messages: [] }),
  ])
  const seen = ai.mock.calls.map(([c]) => [
    c.system.includes('Emma') ? 'A' : 'B',
    JSON.stringify(c.messages).includes('apple') ? 'apple' : 'banana',
  ])
  expect(seen.sort()).toEqual([
    ['A', 'apple'],
    ['B', 'banana'],
  ])
})
