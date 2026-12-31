// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { observeStt, runSttProvider } from './sttPerf.js'
import { transcribeAudio } from './openaiStt.js'

vi.mock('./speechCost.js', () => ({ recordSpeechCost: vi.fn(), sttCostUsd: () => 0 }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('STT_PERF_LOG', '1')
  vi.stubEnv('LOG_LEVEL', 'info')
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('tách thời gian xếp hàng, xử lý và lỗi qua ranh giới phút, không ghi nội dung', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubEnv('AI_CONCURRENCY_STT', '1')
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const request = () =>
    observeStt(async () => {
      const text = await runSttProvider(async () => {
        await gate
        return 'PRIVATE_TRANSCRIPT'
      })
      return new Response(text)
    })
  const both = Promise.all([request(), request()])
  await vi.advanceTimersByTimeAsync(60_000)
  expect(log).toHaveBeenCalledTimes(1)
  const row = (index: number) => {
    const line = String(log.mock.calls[index]![0])
    expect(line).toMatch(/^\[stt-perf\] /)
    expect(line).not.toContain('PRIVATE')
    return JSON.parse(line.slice(line.indexOf('{'))) as unknown
  }
  expect(row(0)).toMatchObject({ active: 2, running: 1, waiting: 1, total: null })
  release()
  await both
  await observeStt(async () => new Response(null, { status: 429 }))
  await observeStt(async () => new Response(null, { status: 400 }))
  await expect(
    observeStt(async () => {
      throw Error('PRIVATE_ERROR')
    }),
  ).rejects.toThrow('PRIVATE_ERROR')
  await vi.advanceTimersByTimeAsync(120_000)
  expect(log).toHaveBeenCalledTimes(2)
  expect(row(1)).toMatchObject({
    ok: 2,
    app429: 1,
    errors: 1,
    rejected: 1,
    peakActive: 2,
    peakRunning: 1,
    waiting: 0,
    running: 0,
    active: 0,
    provider: { count: 2 },
    queue: { count: 1, maxMs: 60000 },
    total: { count: 5, p95UpperMs: 60000 },
  })
})

it('đếm 429 của nhà cung cấp kể cả khi thử lại thành công', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubEnv('GROQ_API_KEY', 'fake-one,fake-two')
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('PRIVATE_ERROR', { status: 429 }))
      .mockResolvedValueOnce(Response.json({ text: 'PRIVATE_TRANSCRIPT' })),
  )
  await observeStt(
    async () =>
      new Response(
        await runSttProvider(() => transcribeAudio(new ArrayBuffer(2), 'audio/webm', 'vi')),
      ),
  )
  await vi.advanceTimersByTimeAsync(60_000)
  const line = String(log.mock.calls[0]![0])
  expect(line).toContain('"provider429":1')
  expect(line).toContain('"app429":0')
  expect(line).not.toMatch(/PRIVATE|fake-one|fake-two/)
})

it('tắt log không thay đổi kết quả và không hẹn giờ', async () => {
  vi.stubEnv('STT_PERF_LOG', '0')
  const count = vi.getTimerCount()
  const result = await observeStt(async () => new Response(await runSttProvider(async () => 'ok')))
  expect(await result.text()).toBe('ok')
  expect(vi.getTimerCount()).toBe(count)
})

it('production bật mặc định, lỗi ghi log không làm hỏng cửa sổ sau', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('STT_PERF_LOG', undefined)
  const log = vi
    .spyOn(console, 'log')
    .mockImplementation(() => {})
    .mockImplementationOnce(() => {
      throw Error('LOG_UNAVAILABLE')
    })
  for (let i = 0; i < 2; i++) {
    const response = await observeStt(async () => new Response('ok'))
    expect(response.status).toBe(200)
    await vi.advanceTimersByTimeAsync(60_000)
  }
  expect(log).toHaveBeenCalledTimes(2)
  expect(String(log.mock.calls[1]![0])).toContain('"ok":1')
})
