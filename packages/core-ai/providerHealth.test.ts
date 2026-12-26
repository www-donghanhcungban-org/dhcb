// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callAnthropicText, recordedAnthropicCall } from './anthropicClient'
import { runAnthropicToolLoop } from './anthropicToolLoop'
import { callGroqChatWithKeyPool } from './chatProviders'
import { callGemini } from './geminiApi'
import { getAnthropicRoute } from './aiConfig'
import { __resetGroqKeyRotationForTests } from './groqKeyPool'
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
  const params = query.mock.calls[0]?.[1] as
    [Date[], string[], string[], string[], number[]] | undefined
  return (params?.[1] ?? []).map((p, i) => {
    const tier = params![2][i]
    return `${p}${tier && `/${tier}`}:${params![3][i]}=${params![4][i]}`
  })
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
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('outcomeFromHttp', () => {
  it.each([
    [401, '', 'key'],
    [403, '', 'permission'],
    [402, '', 'credit'],
    [400, 'Your credit balance is too low to access the API', 'credit'],
    [400, 'You have reached your specified API usage limits', 'credit'],
    [400, 'messages: at least one message is required', 'error'],
    [404, 'model: x', 'error'],
    [408, '', 'transient'],
    [429, 'usage limit', 'transient'],
    [529, '', 'transient'],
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
    expect(await flushed()).toEqual(['anthropic/fast:credit=1', 'anthropic/fast:key=1'])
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
    expect(await flushed()).toEqual(['anthropic/fast:ok=1'])
  })

  it('vòng công cụ của Bạn Đồng Hành cũng được ghi', async () => {
    const res = await runAnthropicToolLoop({
      apiKey: 'khoa-gia',
      route: getAnthropicRoute('companion'),
      system: '',
      messages: [{ role: 'user', content: 'chào' }],
      tools: [],
      executeTool: () => Promise.resolve({ content: '' }),
      fetchImpl: json(401, apiError('authentication_error', 'invalid x-api-key')),
    })
    expect(res.kind).toBe('api_error')
    expect(await flushed()).toEqual(['anthropic/smart:key=1'])
  })

  const step = (content: unknown[], stop_reason: string) =>
    json(200, {
      id: 'm',
      type: 'message',
      role: 'assistant',
      model: 'm',
      content,
      stop_reason,
      usage: { input_tokens: 1, output_tokens: 1 },
    })()
  const loop = (...steps: ReturnType<typeof step>[]) =>
    runAnthropicToolLoop({
      apiKey: 'khoa-gia',
      route: getAnthropicRoute('companion'),
      system: '',
      messages: [{ role: 'user', content: 'chào' }],
      tools: [],
      executeTool: () => Promise.resolve({ content: '' }),
      fetchImpl: () => steps.shift()!,
    })
  const TOOL_STEP = [{ type: 'tool_use', id: 't1', name: 'x', input: {} }]
  const TEXT_STEP = [{ type: 'text', text: 'Chào bạn' }]

  it('vòng công cụ chạy được: cả vòng là một lượt ok, dù mấy bước', async () => {
    expect((await loop(step(TEXT_STEP, 'end_turn'))).kind).toBe('success')
    expect(await flushed()).toEqual(['anthropic/smart:ok=1'])
    const res = await loop(step(TOOL_STEP, 'tool_use'), step(TEXT_STEP, 'end_turn'))
    expect(res.kind).toBe('success')
    expect(await flushed()).toEqual(['anthropic/smart:ok=1'])
  })

  it('vòng công cụ hỏng ở bước cuối: một lượt lỗi, các bước trước không tính là được', async () => {
    const res = await loop(step(TOOL_STEP, 'tool_use'), step(TEXT_STEP, 'max_tokens'))
    expect(res.kind).toBe('unusable')
    expect(await flushed()).toEqual(['anthropic/smart:error=1'])
    const down = json(503, apiError('api_error', 'x'))
    await loop(step(TOOL_STEP, 'tool_use'), step(TOOL_STEP, 'tool_use'), down(), down())
    expect(await flushed()).toEqual(['anthropic/smart:transient=1'])
  })

  it('vòng công cụ hết hạn chót trước khi có câu trả lời: một lượt lỗi', async () => {
    const res = await runAnthropicToolLoop({
      apiKey: 'khoa-gia',
      route: getAnthropicRoute('companion'),
      system: '',
      messages: [{ role: 'user', content: 'chào' }],
      tools: [],
      executeTool: () => Promise.resolve({ content: '' }),
      deadlineMs: 0,
      fetchImpl: json(200, {}),
    })
    expect(res.kind).toBe('network_error')
    expect(await flushed()).toEqual(['anthropic/smart:transient=1'])
  })

  it('nơi gọi thẳng SDK (mục Ưu đãi): ghi kết quả, trả và ném y nguyên', async () => {
    expect(await recordedAnthropicCall('offers', () => Promise.resolve(7))).toBe(7)
    const err = new Error('rớt')
    await expect(recordedAnthropicCall('offers', () => Promise.reject(err))).rejects.toBe(err)
    expect(await flushed()).toEqual(['anthropic/offers:ok=1', 'anthropic/offers:transient=1'])
  })

  it('từ chối nội dung không tính là AI hỏng, bị cắt giữa chừng thì tính', async () => {
    recordAnthropicOutcome({ kind: 'unusable', reason: 'refusal' }, 'smart')
    recordAnthropicOutcome({ kind: 'unusable', reason: 'max_tokens' }, 'smart')
    recordAnthropicOutcome({ kind: 'network_error' }, 'smart')
    expect(await flushed()).toEqual([
      'anthropic/smart:error=1',
      'anthropic/smart:ok=1',
      'anthropic/smart:transient=1',
    ])
  })

  const groq = (model = 'm') => callGroqChatWithKeyPool(model, '', [], 10)
  /** Bể Groq giả: mỗi khoá hoặc model hỏng trả mã lỗi của nó, còn lại trả lời được. */
  const groqPool = (keys: string, faults: Record<string, number>) => {
    __resetGroqKeyRotationForTests()
    vi.stubEnv('GROQ_API_KEY', keys)
    const fetch = vi.fn((_url: string, init: { headers: Record<string, string>; body: string }) => {
      const { model } = JSON.parse(init.body) as { model: string }
      const status = faults[init.headers.Authorization!.slice(7)] ?? faults[model]
      return Promise.resolve(
        status
          ? new Response('', { status })
          : new Response(JSON.stringify({ choices: [{ message: { content: 'chào' } }] })),
      )
    })
    vi.stubGlobal('fetch', fetch)
    return fetch
  }

  it('Groq thử nhiều khoá trong một lượt: chỉ ghi kết quả người dùng nhận được', async () => {
    const fetch = groqPool('k1,k2,k3', { k1: 401, k2: 429 })
    for (let i = 0; i < 3; i++) expect((await groq()).kind).toBe('success')
    expect(fetch).toHaveBeenCalledTimes(6)
    expect(await flushed()).toEqual(['groq:ok=3'])
  })

  it('Groq thử nhiều model trong một lượt: model đầu đã bị gỡ không tính là lỗi', async () => {
    const fetch = groqPool('k1', { 'model-cu': 404 })
    expect((await groq('model-cu,model-moi')).kind).toBe('success')
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(await flushed()).toEqual(['groq:ok=1'])
  })

  it('Groq hỏng ở mọi khoá: một lượt lỗi, theo lần thử cuối; bể rỗng thì không ghi', async () => {
    groqPool('k1,k2,k3', { k1: 401, k2: 401, k3: 429 })
    expect((await groq()).kind).toBe('http_error')
    expect(await flushed()).toEqual(['groq:transient=1'])
    vi.stubEnv('GROQ_API_KEY', ' , ')
    expect((await groq()).kind).toBe('network_error')
    expect(await flushed()).toEqual([])
  })

  it('Groq trả lời rỗng là lỗi, như Claude và Gemini', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k')
    vi.stubGlobal('fetch', json(200, { choices: [{ message: { content: ' ' } }] }))
    await groq()
    expect(await flushed()).toEqual(['groq:error=1'])
  })

  it('Groq và Gemini: được, bị từ chối, rớt mạng', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k')
    vi.stubGlobal('fetch', json(200, { choices: [{ message: { content: 'ok' } }] }))
    await groq()
    vi.stubGlobal('fetch', json(401, {}))
    await groq()
    await expect(callGemini('k', 'm', '', [], 10)).rejects.toThrow('Gemini API error (401)')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    )
    await groq()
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
    recordProviderOutcome('groq', 'ok', '', now)
    recordProviderOutcome('gemini', 'ok', '', now - 3 * 3_600_000)
    query.mockReset().mockRejectedValueOnce(new Error('mất kết nối'))
    await expect(flushProviderOutcomes(pool, now)).rejects.toThrow('mất kết nối')
    recordProviderOutcome('groq', 'ok', '', now)
    expect(await flushed()).toEqual(['groq:ok=2'])
  })
})
