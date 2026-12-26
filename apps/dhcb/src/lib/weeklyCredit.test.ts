import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchWeeklyCredit } from './weeklyCredit'

vi.mock('@core/authHeader', () => ({
  getAuthHeader: vi.fn(() => ({ Authorization: 'Bearer fake-token' })),
}))

describe('fetchWeeklyCredit — số lượt AI đã dùng hôm nay', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function respond(data: unknown) {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => data } as Response)
  }

  it('server trả thành công → lấy đúng số đã dùng, bỏ qua trường cũ', async () => {
    respond({
      plan: 'vip',
      unlimited: true,
      usedToday: 9999,
      freeWeeklyCredit: null,
      freeWeeklyCap: 0,
    })
    await expect(fetchWeeklyCredit()).resolves.toEqual({ unlimited: true, usedToday: 9999 })
    expect(fetch).toHaveBeenCalledWith(
      '/api/usage-summary',
      expect.objectContaining({ headers: { Authorization: 'Bearer fake-token' } }),
    )
  })

  it.each([
    { plan: null, freeWeeklyCredit: null, freeWeeklyCap: 0 },
    { unlimited: true },
    { unlimited: true, usedToday: -1 },
    { unlimited: true, usedToday: 1.5 },
    { usedToday: 1 },
  ])('payload ngoài hợp đồng %o → null', async (data) => {
    respond(data)
    await expect(fetchWeeklyCredit()).resolves.toBeNull()
  })

  it('server trả HTTP lỗi → null', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500 } as Response)
    await expect(fetchWeeklyCredit()).resolves.toBeNull()
  })

  it('mất mạng (fetch reject) → null, không throw', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network down'))
    await expect(fetchWeeklyCredit()).resolves.toBeNull()
  })
})
