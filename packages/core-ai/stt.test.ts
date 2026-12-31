// Test handler /api/stt (packages/core-ai/stt.ts) — mock auth/security/usage/transcribeAudio
// để test OFFLINE. Trọng tâm: giới hạn lượt (checkAndConsumeUsage) và HOÀN lượt khi provider
// STT lỗi (refundUsage) — tương tự nguyên tắc "đường đi của tiền" ở ai.test.ts.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: 'user-test' }),
  validateContentType: () => true,
  logSecurityEvent: () => {},
}))
vi.mock('@dhcb/core-billing/usage', () => ({
  checkAndConsumeUsage: vi.fn(async () => ({ ok: true as const, day: '2026-08-12' })),
  refundUsage: vi.fn(async () => {}),
}))
vi.mock('./openaiStt.js', () => ({ transcribeAudio: vi.fn() }))
const local = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null))
vi.mock('./voiceLocal.js', () => ({ transcribeLocal: local }))
const query = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: () => ({ query }) }))

import handler from './stt.js'
import * as security from '@dhcb/core-auth/security'
import { checkAndConsumeUsage, refundUsage } from '@dhcb/core-billing/usage'
import { transcribeAudio } from './openaiStt.js'

const mockedConsume = vi.mocked(checkAndConsumeUsage)
const mockedRefund = vi.mocked(refundUsage)
const mockedTranscribe = vi.mocked(transcribeAudio)

function makeRequest(body?: object): Request {
  return new Request('http://localhost/api/stt', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer x' },
    body: JSON.stringify(
      body ?? { audio_b64: Buffer.from('audio').toString('base64'), lang: 'en' },
    ),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedConsume.mockResolvedValue({ ok: true, day: '2026-08-12' })
  mockedTranscribe.mockResolvedValue('xin chào')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ghi nhận chi phí STT theo yêu cầu thực tế', () => {
  it.each([
    ['groq', '', 'whisper-large-v3-turbo', 0.04 / 120],
    ['groq', 'whisper-large-v3', 'whisper-large-v3', 0],
    ['openai', '', 'gpt-4o-mini-transcribe', 0],
    ['openai', 'whisper-large-v3-turbo', 'whisper-large-v3-turbo', 0],
  ] as const)('%s với STT_MODEL=%s', async (provider, override, model, cost) => {
    vi.stubEnv('GROQ_API_KEY', provider === 'groq' ? 'first,second' : '')
    vi.stubEnv('OPENAI_API_KEY', 'fake')
    vi.stubEnv('STT_MODEL', override)
    vi.stubEnv('OPENAI_STT_MODEL', '')
    const request = vi.fn(async (_url: string, init: RequestInit) => {
      expect((init.body as FormData).get('model')).toBe(model)
      return Response.json({ text: 'ok' })
    })
    if (provider === 'groq') request.mockResolvedValueOnce(new Response('', { status: 429 }))
    vi.stubGlobal('fetch', request)
    const real = await vi.importActual<typeof import('./openaiStt.js')>('./openaiStt.js')
    mockedTranscribe.mockImplementationOnce(real.transcribeAudio)
    expect(await (await handler(makeRequest())).json()).toEqual({ text: 'ok' })
    expect(request).toHaveBeenCalledTimes(provider === 'groq' ? 2 : 1)
    expect(query).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('ai_token_usage_daily'), [
      expect.any(String),
      provider,
      model,
      'stt',
      expect.closeTo(cost, 9),
    ])
  })
})

describe('handler /api/stt — cổng vào', () => {
  it('OPTIONS → 204', async () => {
    const res = await handler(new Request('http://localhost/api/stt', { method: 'OPTIONS' }))
    expect(res.status).toBe(204)
  })

  it('GET → 405', async () => {
    const res = await handler(new Request('http://localhost/api/stt', { method: 'GET' }))
    expect(res.status).toBe(405)
  })

  it('Content-Type sai → 415', async () => {
    vi.spyOn(security, 'validateContentType').mockReturnValueOnce(false)
    const res = await handler(makeRequest())
    expect(res.status).toBe(415)
  })

  it('Rate limit vượt quá → 429', async () => {
    vi.spyOn(security, 'checkRateLimit').mockResolvedValueOnce(false)
    const res = await handler(makeRequest())
    expect(res.status).toBe(429)
  })

  it('Chưa đăng nhập → 401', async () => {
    vi.spyOn(security, 'validateAuth').mockResolvedValueOnce(null)
    const res = await handler(makeRequest())
    expect(res.status).toBe(401)
  })

  it('Thiếu audio_b64 → 400', async () => {
    const res = await handler(makeRequest({ audio_b64: '' }))
    expect(res.status).toBe(400)
  })

  it('audio_b64 quá dài → 413', async () => {
    const res = await handler(makeRequest({ audio_b64: 'a'.repeat(9 * 1024 * 1024) }))
    expect(res.status).toBe(413)
  })

  it('audio_b64 không phải base64 hợp lệ → 400', async () => {
    // ký tự '!' không nằm trong bảng base64 hợp lệ
    const res = await handler(makeRequest({ audio_b64: '!!!not-base64!!!' }))
    expect(res.status).toBe(400)
  })

  it('Hết lượt dùng (usage gate) → 429, KHÔNG gọi transcribeAudio', async () => {
    mockedConsume.mockResolvedValueOnce({ ok: false, message: 'Hết lượt hôm nay' })
    const res = await handler(makeRequest())
    expect(res.status).toBe(429)
    expect(mockedTranscribe).not.toHaveBeenCalled()
  })
})

describe('handler /api/stt — luồng nhận diện', () => {
  it('nhận diện thành công → 200 kèm text, KHÔNG hoàn lượt', async () => {
    const res = await handler(makeRequest())
    expect(res.status).toBe(200)
    const data = (await res.json()) as { text: string }
    expect(data.text).toBe('xin chào')
    expect(mockedRefund).not.toHaveBeenCalled()
  })

  it('transcribeAudio ném lỗi → 500 + HOÀN lượt', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockedTranscribe.mockRejectedValueOnce(new Error('Groq STT lỗi (500): boom'))
    const res = await handler(makeRequest())
    expect(query).not.toHaveBeenCalled()
    expect(res.status).toBe(500)
    // Hoàn lượt phải nhắm ĐÚNG NGÀY đã trừ (do checkAndConsumeUsage trả về), không phải
    // "hôm nay" tính lại — audit 2026-08-12: một lượt trừ lúc 23:59 giờ VN mà hoàn lúc 00:01
    // sẽ hoàn vào dòng ngày mới (credits_spent đang 0 → greatest(-1,0)=0) và bốc hơi.
    expect(mockedRefund).toHaveBeenCalledWith('user-test', 'stt', '2026-08-12')
    const data = (await res.json()) as { error: string }
    expect(data.error).toMatch(/Không nhận diện được giọng nói/)
    // Thông điệp nội bộ của provider không lọt ra client (audit 2026-10-10, E1.8).
    expect(data.error).not.toContain('boom')
    expect(errorLog).toHaveBeenCalledWith('[500] stt STT_PROVIDER_FAILED')
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('boom')
  })

  it('lang mặc định "en" khi không truyền', async () => {
    await handler(
      new Request('http://localhost/api/stt', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: 'Bearer x' },
        body: JSON.stringify({ audio_b64: Buffer.from('audio').toString('base64') }),
      }),
    )
    expect(mockedTranscribe).toHaveBeenCalledWith(expect.anything(), 'audio/webm', 'en')
  })

  it('lang không hợp lệ → 400', async () => {
    const res = await handler(
      makeRequest({ audio_b64: Buffer.from('audio').toString('base64'), lang: 'fr' }),
    )
    expect(res.status).toBe(400)
  })
})

it('đàm thoại thiếu Groq thì dừng trước khi tính lượt, không chuyển sang OpenAI', async () => {
  vi.stubEnv('GROQ_API_KEY', '')
  try {
    const res = await handler(
      makeRequest({ audio_b64: 'YWJj', mime: 'audio/wav', lang: 'vi', liveVoice: true }),
    )
    expect(res.status).toBe(503)
    expect(mockedConsume).not.toHaveBeenCalled()
    expect(mockedTranscribe).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllEnvs()
  }
})

describe('nhận dạng tại máy', () => {
  it('có kết quả thì không gọi nhà cung cấp, vẫn tính lượt', async () => {
    local.mockResolvedValueOnce('nghe tại máy')
    expect(await (await handler(makeRequest())).json()).toEqual({ text: 'nghe tại máy' })
    expect(mockedTranscribe).not.toHaveBeenCalled()
    expect(mockedConsume).toHaveBeenCalledOnce()
    expect(mockedRefund).not.toHaveBeenCalled()
  })

  it('không dùng được thì chuyển sang nhà cung cấp', async () => {
    expect(await (await handler(makeRequest())).json()).toEqual({ text: 'xin chào' })
    expect(mockedTranscribe).toHaveBeenCalledOnce()
  })
})
