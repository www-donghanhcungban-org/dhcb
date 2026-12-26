import { describe, expect, it, vi } from 'vitest'

const counter = vi.hoisted(() => ({
  consume: vi.fn(async () => 'ok' as 'ok' | 'exhausted' | 'unavailable'),
  release: vi.fn(async () => {}),
}))
vi.mock('./security.js', () => ({
  consumeDailyCounterStatus: counter.consume,
  releaseDailyCounter: counter.release,
  rateLimitSubject: (ip: string) => ip,
}))

import { reserveSignup, releaseSignup, SIGNUP_IP_DAILY_LIMIT } from './signupLimit.js'

describe('trần đăng ký theo IP mỗi ngày', () => {
  it('còn chỗ → cho tạo, đếm theo IP với trần đã định', async () => {
    expect(await reserveSignup('1.2.3.4')).toBe(true)
    expect(counter.consume).toHaveBeenLastCalledWith('signup:ip:1.2.3.4', SIGNUP_IP_DAILY_LIMIT)
  })

  it('hết trần → từ chối', async () => {
    counter.consume.mockResolvedValueOnce('exhausted')
    expect(await reserveSignup('1.2.3.4')).toBe(false)
  })

  it.each(['unavailable' as const])('không đếm được (%s) → không chặn người thật', async (s) => {
    counter.consume.mockResolvedValueOnce(s)
    expect(await reserveSignup('1.2.3.4')).toBe(true)
  })

  it('không rõ IP → bỏ qua; tạo hỏng thì trả lại lượt', async () => {
    counter.consume.mockClear()
    expect(await reserveSignup('')).toBe(true)
    expect(counter.consume).not.toHaveBeenCalled()
    await releaseSignup('1.2.3.4')
    expect(counter.release).toHaveBeenCalledWith('signup:ip:1.2.3.4')
  })
})
