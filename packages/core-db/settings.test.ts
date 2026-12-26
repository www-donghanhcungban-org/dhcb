import { describe, it, expect, beforeEach, vi } from 'vitest'
import { getAppSettings, invalidateSettingsCache } from './settings.js'
import { PublicAppSettingsSchema } from '@dhcb/core-contracts/appSettings'

const queryMock = vi.fn()
vi.mock('./pgPool.js', () => ({
  getPgPool: () => ({ query: (...args: unknown[]) => queryMock(...args) }),
}))

beforeEach(() => {
  queryMock.mockReset()
  invalidateSettingsCache()
})

describe('settings — getAppSettings', () => {
  it('đọc từ DB thành công và cache lại trong TTL', async () => {
    const mockRow = {
      ai_circuit_breaker: true,
      leaderboard_enabled: true,
      updated_at: new Date('2026-08-18T00:00:00.000Z'),
    }
    queryMock.mockResolvedValue({ rows: [mockRow] })

    const res1 = await getAppSettings()
    expect(res1.aiCircuitBreaker).toBe(true)
    expect(res1.leaderboardEnabled).toBe(true)

    // Lần 2 lấy từ cache, không gọi lại DB
    const res2 = await getAppSettings()
    expect(res2).toEqual(res1)
    expect(queryMock).toHaveBeenCalledTimes(1)
  })

  it('DB không có dòng nào (rows rỗng) → trả giá trị mặc định', async () => {
    queryMock.mockResolvedValue({ rows: [] })

    const res = await getAppSettings()
    expect(res.aiCircuitBreaker).toBe(false)
    expect(res.leaderboardEnabled).toBe(false)
    // [audit M9] Kết quả phải parse được qua hợp đồng công khai.
    expect(PublicAppSettingsSchema.safeParse(res).success).toBe(true)
  })

  it('DB ném lỗi → fallback chỉ để hiển thị', async () => {
    queryMock.mockRejectedValue(new Error('connection timeout'))

    const res = await getAppSettings()
    expect(res.aiCircuitBreaker).toBe(false)
  })
})

describe('settings — cổng chi phí', () => {
  it('không cho fallback hiển thị đầu độc cache authoritative', async () => {
    queryMock.mockResolvedValue({ rows: [] })
    await getAppSettings()
    await expect(getAppSettings({ requireAvailable: true })).rejects.toThrow()
    expect(queryMock).toHaveBeenCalledTimes(2)
  })

  it('từ chối khi DB lỗi và cho retry sau khi DB phục hồi', async () => {
    queryMock.mockRejectedValueOnce(new Error('offline'))
    await expect(getAppSettings({ requireAvailable: true })).rejects.toThrow('offline')
    queryMock.mockResolvedValue({
      rows: [
        {
          ai_circuit_breaker: true,
          updated_at: new Date(),
        },
      ],
    })
    expect((await getAppSettings({ requireAvailable: true })).aiCircuitBreaker).toBe(true)
  })

  it('đọc cùng runner transaction, không dùng hoặc làm bẩn cache ngoài transaction', async () => {
    const row = {
      ai_circuit_breaker: false,
      updated_at: new Date(),
    }
    queryMock.mockResolvedValue({ rows: [row] })
    await getAppSettings()
    const runner = {
      query: vi.fn().mockResolvedValue({ rows: [{ ...row, ai_circuit_breaker: true }] }),
    }
    expect((await getAppSettings({ requireAvailable: true, runner })).aiCircuitBreaker).toBe(true)
    expect(runner.query).toHaveBeenCalledTimes(1)
    expect((await getAppSettings()).aiCircuitBreaker).toBe(false)
    expect(queryMock).toHaveBeenCalledTimes(1)
  })

  it('không mặc định cầu dao tắt khi cột cấu hình bị thiếu', async () => {
    queryMock.mockResolvedValue({
      rows: [
        {
          updated_at: new Date(),
        },
      ],
    })
    await expect(getAppSettings({ requireAvailable: true })).rejects.toThrow()
  })
})
