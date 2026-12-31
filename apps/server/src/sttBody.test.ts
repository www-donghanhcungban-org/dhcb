// @vitest-environment node
import { createServer, request } from 'node:http'
import express from 'express'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { registerApiRoutes } from './routes.js'

const fake = vi.hoisted(() => ({
  consume: vi.fn(async () => ({ ok: true, day: '2026-12-31' })),
  transcribe: vi.fn<(audio: ArrayBuffer, mime: string, lang: string) => Promise<string>>(
    async () => 'xin chào',
  ),
}))
vi.mock('@dhcb/core-auth/security', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dhcb/core-auth/security')>()),
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: 'stt-test' }),
}))
vi.mock('@dhcb/core-billing/usage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dhcb/core-billing/usage')>()),
  checkAndConsumeUsage: fake.consume,
}))
vi.mock('@dhcb/core-ai/openaiStt', () => ({ transcribeAudio: fake.transcribe }))

const app = express()
const server = createServer(app)
let url: string
beforeAll(async () => {
  registerApiRoutes(app)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Thiếu cổng HTTP')
  url = 'http://127.0.0.1:' + address.port + '/api/stt'
})
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('ALLOWED_ORIGINS', 'https://donghanhcungban.org')
})

afterEach(() => {
  vi.unstubAllEnvs()
})
async function post(body: unknown, origin = 'https://donghanhcungban.org') {
  return send(JSON.stringify(body), origin)
}

function send(payload: string, origin: string) {
  return new Promise<number>((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
      },
      (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode!))
      },
    )
    req.on('error', reject)
    req.end(payload)
  })
}

it('chỉ phân tích JSON âm thanh một lần và tính đúng một lượt', async () => {
  const audio = Buffer.alloc(256 * 1024, 0xab)
  const body = { audio_b64: audio.toString('base64'), mime: 'audio/ogg', lang: 'vi' }
  const parse = vi.spyOn(JSON, 'parse')
  try {
    expect(await post(body)).toBe(200)
    expect(fake.consume).toHaveBeenCalledTimes(1)
    expect(fake.transcribe).toHaveBeenCalledTimes(1)
    const [bytes, mime, lang] = fake.transcribe.mock.calls[0]!
    expect(Buffer.from(bytes).equals(audio)).toBe(true)
    expect([mime, lang]).toEqual(['audio/ogg', 'vi'])
    expect(parse.mock.calls.filter(([s]) => s.includes(body.audio_b64))).toHaveLength(1)
  } finally {
    parse.mockRestore()
  }
})

// Chạy riêng để so cùng tải giữa hai commit. Không trộn số đo với thời gian khởi động Vitest.
if (process.env.BENCH_STT === '1') {
  it('đo HTTP STT cục bộ', async () => {
    for (const kib of [64, 256, 1024]) {
      const payload = JSON.stringify({
        audio_b64: Buffer.alloc(kib * 1024, 0xab).toString('base64'),
      })
      const times: number[] = []
      const batch = async () => {
        const start = performance.now()
        const results = await Promise.all(
          Array.from({ length: 8 }, () => send(payload, 'https://donghanhcungban.org')),
        )
        const elapsed = performance.now() - start
        expect(results).toEqual(Array(8).fill(200))
        expect(fake.transcribe).toHaveBeenCalledTimes(8)
        expect(fake.consume).toHaveBeenCalledTimes(8)
        vi.clearAllMocks()
        return elapsed
      }
      await batch()
      for (let i = 0; i < 15; i++) times.push(await batch())
      times.sort((a, b) => a - b)
      process.stdout.write(kib + ' KiB, trung vị ms/8 yêu cầu ' + times[7]!.toFixed(2) + '\n')
    }
  }, 60_000)
}

it('từ chối sai nguồn, NUL lồng, sai ngôn ngữ và base64 lỗi trước khi tính lượt', async () => {
  const valid = { audio_b64: 'YWJj' }
  expect(await post(valid, 'https://example.invalid')).toBe(403)
  expect(await post({ ...valid, extra: [String.fromCharCode(0)] })).toBe(400)
  expect(await post({ ...valid, lang: 'fr' })).toBe(400)
  expect(await post({ audio_b64: 'YWJj!' })).toBe(400)
  expect(fake.consume).not.toHaveBeenCalled()
  expect(fake.transcribe).not.toHaveBeenCalled()
})
