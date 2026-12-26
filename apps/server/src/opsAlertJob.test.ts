// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startOpsAlertJob } from './opsAlertJob.js'

const MINUTE = 60_000

describe('startOpsAlertJob', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function start(check: () => Promise<{ mail: string; open: string[] } | null>, flush = vi.fn()) {
    const log = vi.fn()
    flush.mockResolvedValue(undefined)
    return { log, flush, job: startOpsAlertJob({ flush, check, log }) }
  }

  it('không chạy gì lúc khởi động, sau đó mỗi phút một nhịp, dừng được', async () => {
    const check = vi.fn().mockResolvedValue(null)
    const { flush, job } = start(check)
    expect(check).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3 * MINUTE)
    expect(check).toHaveBeenCalledTimes(3)
    expect(flush).toHaveBeenCalledTimes(3)
    await job.stop()
    flush.mockClear()
    await vi.advanceTimersByTimeAsync(3 * MINUTE)
    expect(check).toHaveBeenCalledTimes(3)
  })

  it('lượt trước chưa xong thì không chạy chồng', async () => {
    const check = vi.fn(() => new Promise<null>(() => {}))
    start(check)
    await vi.advanceTimersByTimeAsync(5 * MINUTE)
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('CSDL lỗi liên tục: không ném ra ngoài, ghi nhật ký một lần, hết lỗi rồi lỗi lại thì ghi tiếp', async () => {
    const check = vi
      .fn()
      .mockRejectedValueOnce(new Error('mất CSDL'))
      .mockRejectedValueOnce(new Error('mất CSDL'))
      .mockResolvedValueOnce({ mail: 'none', open: [] })
      .mockRejectedValue(new Error('mất CSDL'))
    const { log } = start(check)
    await vi.advanceTimersByTimeAsync(5 * MINUTE)
    expect(log).toHaveBeenCalledTimes(2)
  })

  it('ghi số đếm hỏng vẫn kiểm sự cố', async () => {
    const check = vi.fn().mockResolvedValue({ mail: 'none', open: [] })
    const { log, flush } = start(check)
    flush.mockRejectedValue(new Error('mất CSDL'))
    await vi.advanceTimersByTimeAsync(2 * MINUTE)
    expect(check).toHaveBeenCalledTimes(2)
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('CSDL chết làm hỏng cả hai việc: mỗi câu lỗi chỉ ghi một lần', async () => {
    const check = vi.fn().mockRejectedValue(new Error('mất CSDL'))
    const { log, flush } = start(check)
    flush.mockRejectedValue(new Error('mất CSDL'))
    await vi.advanceTimersByTimeAsync(20 * MINUTE)
    expect(log).toHaveBeenCalledTimes(2)
  })

  it('dừng: không chạy nhịp mới, chờ nhịp đang chạy rồi ghi nốt số đếm; ghi hỏng cũng không ném', async () => {
    let finishCheck: (r: null) => void = () => {}
    const check = vi.fn(() => new Promise<null>((resolve) => (finishCheck = resolve)))
    const { flush, job } = start(check)
    await vi.advanceTimersByTimeAsync(MINUTE)
    let stopped = false
    const stop = Promise.resolve(job.stop()).then(() => (stopped = true))
    await vi.advanceTimersByTimeAsync(2 * MINUTE)
    expect(stopped).toBe(false)
    expect(check).toHaveBeenCalledTimes(1)
    finishCheck(null)
    await stop
    expect(flush).toHaveBeenCalledTimes(2)
    flush.mockRejectedValue(new Error('mất CSDL'))
    await job.stop() // gọi lại được: ghi nốt số đếm phát sinh khi chờ request xong
    expect(flush).toHaveBeenCalledTimes(3)
  })

  it('gọi dừng lần hai phải chờ lần ghi đang dở của lần một, không thoát giữa chừng', async () => {
    let written: () => void = () => {}
    const { flush, job } = start(vi.fn().mockResolvedValue(null))
    flush.mockImplementationOnce(() => new Promise<void>((resolve) => (written = resolve)))
    void job.stop()
    let done = false
    const second = job.stop().then(() => (done = true))
    await vi.advanceTimersByTimeAsync(100)
    expect(done).toBe(false)
    written()
    await second
    expect(flush).toHaveBeenCalledTimes(2)
  })

  it('gửi thư hỏng hoặc chưa có người nhận đều hiện trong nhật ký', async () => {
    const check = vi
      .fn()
      .mockResolvedValueOnce({ mail: 'failed', open: ['backup'] })
      .mockResolvedValueOnce({ mail: 'no_recipient', open: ['backup'] })
    const { log } = start(check)
    await vi.advanceTimersByTimeAsync(2 * MINUTE)
    expect(log.mock.calls[0]?.[0]).toContain('backup')
    expect(log.mock.calls[1]?.[0]).toContain('OPS_ALERT_EMAIL')
  })

  it('server.ts bật nhịp ở MỌI instance, không nằm trong khối chỉ dành cho instance 0', () => {
    const source = readFileSync(fileURLToPath(new URL('./server.ts', import.meta.url)), 'utf8')
    const start = source.indexOf('startOpsAlertJob({')
    expect(start).toBeGreaterThan(source.indexOf('app.listen(PORT'))
    expect(start).toBeLessThan(source.indexOf('const pm2Instance'))
  })

  it('server.ts tắt êm: dừng nhịp ngay, ghi nốt số đếm trước khi thoát, vẫn có hạn cứng', () => {
    const source = readFileSync(fileURLToPath(new URL('./server.ts', import.meta.url)), 'utf8')
    const shutdown = source.slice(source.indexOf('function shutdown()'))
    expect(shutdown.match(/opsAlertJob\?\.stop\(\)/g)).toHaveLength(2)
    expect(shutdown.indexOf('opsAlertJob?.stop()')).toBeLessThan(shutdown.indexOf('server.close('))
    expect(shutdown).toMatch(/setTimeout\(exit, 5000\)/)
  })
})
