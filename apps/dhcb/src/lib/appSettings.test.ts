import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'

import {
  getAppSettings,
  isLeaderboardEnabled,
  refreshAppSettings,
  subscribeAppSettings,
} from './appSettings'

const CACHE_KEY = 'app_settings_cache'

describe('appSettings — cache localStorage + refresh từ server', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('chưa có cache → leaderboard tắt', () => {
    expect(isLeaderboardEnabled()).toBe(false)
  })

  it('refreshAppSettings: fetch OK → cập nhật current, ghi localStorage và báo cho UI', async () => {
    const newSettings = { leaderboardEnabled: true, updatedAt: '2026-08-01T00:00:00.000Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        // Server trả thêm `aiCircuitBreaker` — trường lạ bị bỏ, không làm hỏng parse.
        json: async () => ({ ...newSettings, aiCircuitBreaker: false }),
      }),
    )
    const listener = vi.fn()
    const unsubscribe = subscribeAppSettings(listener)
    await refreshAppSettings()
    expect(isLeaderboardEnabled()).toBe(true)
    expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual(newSettings)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    await refreshAppSettings()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('refreshAppSettings: body lệch hợp đồng → giữ giá trị cũ, không ghi cache', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({ leaderboardEnabled: 'true', updatedAt: '2026-09-01T00:00:00.000Z' }),
      }),
    )
    const before = getAppSettings()
    await refreshAppSettings()
    expect(getAppSettings()).toBe(before)
    expect(localStorage.getItem(CACHE_KEY)).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('refreshAppSettings: server trả 304 → giữ nguyên cache, không parse json', async () => {
    const jsonSpy = vi.fn()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 304, ok: false, json: jsonSpy }))
    const before = getAppSettings()
    await refreshAppSettings()
    expect(jsonSpy).not.toHaveBeenCalled()
    expect(getAppSettings()).toEqual(before)
  })

  it('refreshAppSettings: server lỗi (not ok, không phải 304) → bỏ qua êm', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ status: 500, ok: false, json: async () => ({}) }),
    )
    const before = getAppSettings()
    await refreshAppSettings()
    expect(getAppSettings()).toEqual(before)
  })

  it('refreshAppSettings: fetch ném lỗi mạng → bắt lỗi, không crash', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    await expect(refreshAppSettings()).resolves.toBeUndefined()
  })
})

// loadFromLocalStorage() chỉ chạy 1 LẦN lúc import module (khởi tạo biến `current`),
// nên phải reset module + import lại để phủ các nhánh đọc cache lúc khởi động.
describe('appSettings — khởi tạo `current` từ cache localStorage lúc load module', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('cache hợp lệ theo hợp đồng (kể cả còn trường hạn mức cũ) → dùng luôn', async () => {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        limits: { free: 40, vip: 400 },
        leaderboardEnabled: true,
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    )
    const mod = await import('./appSettings')
    expect(mod.getAppSettings().updatedAt).toBe('2026-01-01T00:00:00.000Z')
    expect(mod.isLeaderboardEnabled()).toBe(true)
  })

  it('cache thiếu trường bắt buộc → coi như không có cache', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ updatedAt: '2026-01-01T00:00:00.000Z' }))
    const mod = await import('./appSettings')
    expect(mod.getAppSettings().updatedAt).toBe('1970-01-01T00:00:00.000Z')
  })

  it('cache là JSON hỏng → bắt lỗi, dùng mặc định', async () => {
    localStorage.setItem(CACHE_KEY, '{bad json')
    const mod = await import('./appSettings')
    expect(mod.getAppSettings().updatedAt).toBe('1970-01-01T00:00:00.000Z')
  })
})
