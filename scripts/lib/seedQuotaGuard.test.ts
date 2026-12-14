import { describe, expect, it } from 'vitest'
import { CallPacer, formatWait, parseMaxCalls } from './seedQuotaGuard.ts'

describe('parseMaxCalls', () => {
  it('không đặt → không giới hạn', () => {
    expect(parseMaxCalls(undefined)).toBe(Infinity)
    expect(parseMaxCalls('')).toBe(Infinity)
  })
  it('số nguyên dương hợp lệ', () => {
    expect(parseMaxCalls('95')).toBe(95)
    expect(parseMaxCalls('1')).toBe(1)
  })
  it('giá trị sai thì ném lỗi (không âm thầm chạy không trần)', () => {
    for (const bad of ['0', '-3', 'abc', '1.5', '1e3', ' 5', '99999999999999999999']) {
      expect(() => parseMaxCalls(bad), bad).toThrow(/không hợp lệ/)
    }
  })
})

describe('CallPacer — giãn nhịp tối thiểu giữa các lệnh', () => {
  const setup = (interval: number) => {
    let t = 1_000_000
    const sleeps: number[] = []
    const pacer = new CallPacer(
      interval,
      () => t,
      async (ms) => {
        sleeps.push(ms)
        t += ms
      },
    )
    return { pacer, sleeps, advance: (ms: number) => (t += ms) }
  }

  it('lệnh đầu tiên không phải chờ', async () => {
    const { pacer, sleeps } = setup(7000)
    await pacer.beforeCall()
    expect(sleeps).toEqual([])
  })
  it('lệnh liền kề phải chờ đủ khoảng cách', async () => {
    const { pacer, sleeps } = setup(7000)
    await pacer.beforeCall()
    await pacer.beforeCall()
    expect(sleeps).toEqual([7000])
  })
  it('thời gian đã trôi qua (gọi API mất 3 s) được trừ vào phần phải chờ', async () => {
    const { pacer, sleeps, advance } = setup(7000)
    await pacer.beforeCall()
    advance(3000)
    await pacer.beforeCall()
    expect(sleeps).toEqual([4000])
  })
  it('đã quá khoảng cách thì không chờ', async () => {
    const { pacer, sleeps, advance } = setup(7000)
    await pacer.beforeCall()
    advance(9000)
    await pacer.beforeCall()
    expect(sleeps).toEqual([])
  })
  it('khoảng cách 0 = tắt giãn nhịp', async () => {
    const { pacer, sleeps } = setup(0)
    for (let i = 0; i < 5; i++) await pacer.beforeCall()
    expect(sleeps).toEqual([])
  })
})

describe('formatWait', () => {
  it('giây / phút / giờ', () => {
    expect(formatWait(30)).toBe('30 giây')
    expect(formatWait(180)).toBe('3 phút')
    expect(formatWait(67515)).toBe('18 giờ 45 phút')
    expect(formatWait(7200)).toBe('2 giờ')
    expect(formatWait(-5)).toBe('0 giây')
  })
})
