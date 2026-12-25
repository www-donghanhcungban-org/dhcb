// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callAnthropicText } from './anthropicClient'
import { runAnthropicToolLoop } from './anthropicToolLoop'
import { callGroqChat } from './chatProviders'
import { callGemini } from './geminiApi'
import { getAnthropicRoute } from './aiConfig'
import {
  flushProviderOutcomes,
  outcomeFromHttp,
  recordAnthropicOutcome,
  recordProviderOutcome,
  resetProviderOutcomes,
} from './providerHealth'

const query = vi.fn()
const pool = { query } as unknown as Parameters<typeof flushProviderOutcomes>[0]

/** Ghi xuống CSDL giả rồi đọc lại dạng `provider:outcome=calls`. */
async function flushed(): Promise<string[]> {
  query.mockReset().mockResolvedValue({ rows: [] })
  await flushProviderOutcomes(pool)
  const params = query.mock.calls[0]?.[1] as [Date[], string[], string[], number[]] | undefined
  return (params?.[1] ?? []).map((p, i) => `${p}:${params![2][i]}=${params![3][i]}`)
}

function json(status: number, body: unknown) {
  return vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  )
}

const claude = (fetchImpl: typeof fetch) =>
  callAnthropicText({
    apiKey: 'khoa-gia',
    route: getAnthropicRoute('converse'),
    system: '',
    messages: [{ role: 'user', content: 'chào' }],
    fetchImpl,
  })

const apiError = (type: string, message: string) => ({ type: 'error', error: { type, message } })

beforeEach(() => resetProviderOutcomes())
afterEach(() => vi.unstubAllGlobals())

describe('outcomeFromHttp', () => {
  it.each([
    [401, '', 'key'],
    [403, '', 'permission'],
    [402, '', 'credit'],
    [400, 'Your credit balance is too low to access the API', 'credit'],
    [400, 'You have reached your specified API usage limits', 'credit'],
    [400, 'messages: at least one message is required', 'error'],
    [429, 'usage limit', 'error'],
    [529, '', 'error'],
  ])('%i "%s" → %s', (status, text, expected) => {
    expect(outcomeFromHttp(status, text)).toBe(expected)
  })
})

describe('ghi kết quả thật tại hàm gọi nhà cung cấp', () => {
  it('Claude bị từ chối khoá (401) và hết số dư (400) được ghi đúng loại', async () => {
    await claude(json(401, apiError('authentication_error', 'invalid x-api-key')))
    await claude(
      json(400, apiError('invalid_request_error', 'Your credit balance is too low to access')),
    )
    expect(await flushed()).toEqual(['anthropic:credit=1', 'anthropic:key=1'])
  })

  it('Claude trả lời được → ok', async () => {
    const res = await claude(
      json(200, {
        id: 'm',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: 'Chào bạn' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    )
    expect(res.kind).toBe('success')
    expect(await flushed()).toEqual(['anthropic:ok=1'])
  })

  it('vòng công cụ của Bạn Đồng Hành cũng được ghi', async () => {
    const res = await runAnthropicToolLoop({
      apiKey: 'khoa-gia',
      route: getAnthropicRoute('converse'),
      system: '',
      messages: [{ role: 'user', content: 'chào' }],
      tools: [],
      executeTool: () => Promise.resolve({ content: '' }),
      fetchImpl: json(401, apiError('authentication_error', 'invalid x-api-key')),
    })
    expect(res.kind).toBe('api_error')
    expect(await flushed()).toEqual(['anthropic:key=1'])
  })

  it('từ chối nội dung không tính là AI hỏng, bị cắt giữa chừng thì tính', async () => {
    recordAnthropicOutcome({ kind: 'unusable', reason: 'refusal' })
    recordAnthropicOutcome({ kind: 'unusable', reason: 'max_tokens' })
    recordAnthropicOutcome({ kind: 'network_error' })
    expect(await flushed()).toEqual(['anthropic:error=2', 'anthropic:ok=1'])
  })

  it('Groq và Gemini: được, bị từ chối, rớt mạng', async () => {
    vi.stubGlobal('fetch', json(200, { choices: [{ message: { content: 'ok' } }] }))
    await callGroqChat('k', 'm', '', [], 10)
    vi.stubGlobal('fetch', json(401, {}))
    await callGroqChat('k', 'm', '', [], 10)
    await expect(callGemini('k', 'm', '', [], 10)).rejects.toThrow('Gemini API error (401)')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    )
    await callGroqChat('k', 'm', '', [], 10)
    await expect(callGemini('k', 'm', '', [], 10)).rejects.toThrow()
    vi.stubGlobal('fetch', json(200, { candidates: [{ content: { parts: [{ text: 'chào' }] } }] }))
    expect(await callGemini('k', 'm', '', [], 10)).toBe('chào')
    expect(await flushed()).toEqual([
      'gemini:error=1',
      'gemini:key=1',
      'gemini:ok=1',
      'groq:error=1',
      'groq:key=1',
      'groq:ok=1',
    ])
  })
})

describe('flushProviderOutcomes', () => {
  it('không có gì thì không chạm CSDL; ghi xong thì số đếm về 0', async () => {
    expect(await flushed()).toEqual([])
    expect(query).not.toHaveBeenCalled()
    recordProviderOutcome('groq', 'ok')
    recordProviderOutcome('groq', 'ok')
    expect(await flushed()).toEqual(['groq:ok=2'])
    expect(await flushed()).toEqual([])
  })

  it('CSDL hỏng: ném lỗi, giữ số đếm và cộng cả lượt mới; quá 2 giờ thì bỏ', async () => {
    const now = Date.now()
    recordProviderOutcome('groq', 'ok', now)
    recordProviderOutcome('gemini', 'ok', now - 3 * 3_600_000)
    query.mockReset().mockRejectedValueOnce(new Error('mất kết nối'))
    await expect(flushProviderOutcomes(pool, now)).rejects.toThrow('mất kết nối')
    recordProviderOutcome('groq', 'ok', now)
    expect(await flushed()).toEqual(['groq:ok=2'])
  })
})
