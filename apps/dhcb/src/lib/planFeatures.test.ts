import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('planFeatures — ma trận tính năng theo gói', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('chưa có cache localStorage → dùng mặc định (flags rỗng)', async () => {
    const { getPlanFeatureMatrix, isFeatureOnForAnyPlan } = await import('./planFeatures')
    expect(getPlanFeatureMatrix().flags).toEqual({})
    // fail-open: chưa có dữ liệu → coi như bật
    expect(isFeatureOnForAnyPlan('chat')).toBe(true)
  })

  it('có cache localStorage hợp lệ → hydrate ngay lúc import', async () => {
    localStorage.setItem(
      'plan_features_cache',
      JSON.stringify({
        catalog: [{ key: 'chat', label: 'Chat', description: null, sortOrder: 0 }],
        flags: { chat: { free: false, vip: false } },
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    )
    const { getPlanFeatureMatrix, isFeatureOnForAnyPlan } = await import('./planFeatures')
    expect(getPlanFeatureMatrix().updatedAt).toBe('2026-01-01T00:00:00.000Z')
    expect(isFeatureOnForAnyPlan('chat')).toBe(false)
  })

  it('cache localStorage hỏng (JSON lỗi) → không sập, dùng mặc định', async () => {
    localStorage.setItem('plan_features_cache', '{broken json')
    const { getPlanFeatureMatrix } = await import('./planFeatures')
    expect(getPlanFeatureMatrix().flags).toEqual({})
  })

  it('cache thiếu field flags/updatedAt → coi như không hợp lệ, dùng mặc định', async () => {
    localStorage.setItem('plan_features_cache', JSON.stringify({ catalog: [] }))
    const { getPlanFeatureMatrix } = await import('./planFeatures')
    expect(getPlanFeatureMatrix().flags).toEqual({})
  })

  it('không cho phản hồi 200 sai hợp đồng bật lại tính năng đang tắt, phục hồi bằng dữ liệu hợp lệ', async () => {
    const valid = {
      catalog: [],
      flags: { chat: { free: false, vip: false } },
      updatedAt: '2026-12-01T00:00:00.000Z',
    }
    localStorage.setItem('plan_features_cache', JSON.stringify(valid))
    const { refreshPlanFeatures, isFeatureOnForAnyPlan, getPlanFeatureMatrix } =
      await import('./planFeatures')
    for (const invalid of [
      {},
      { ...valid, flags: { chat: { free: 'no', vip: false } } },
      { ...valid, catalog: [{}] },
      { ...valid, updatedAt: 'bad' },
    ]) {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json(invalid))
      await refreshPlanFeatures()
      expect(getPlanFeatureMatrix()).toEqual(valid)
      expect(isFeatureOnForAnyPlan('chat')).toBe(false)
      expect(localStorage.getItem('plan_features_cache')).toBe(JSON.stringify(valid))
    }
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ ...valid, flags: { chat: { free: true, vip: true } } }),
    )
    await refreshPlanFeatures()
    expect(isFeatureOnForAnyPlan('chat')).toBe(true)
  })

  it('bỏ qua cache có cờ sai kiểu', async () => {
    localStorage.setItem(
      'plan_features_cache',
      JSON.stringify({
        catalog: [],
        flags: { chat: null },
        updatedAt: '2026-12-01T00:00:00.000Z',
      }),
    )
    const { getPlanFeatureMatrix } = await import('./planFeatures')
    expect(getPlanFeatureMatrix().flags).toEqual({})
  })

  it('refreshPlanFeatures thành công → cập nhật current + lưu cache mới', async () => {
    const { refreshPlanFeatures, getPlanFeatureMatrix } = await import('./planFeatures')
    const newData = {
      catalog: [],
      flags: { speaking: { free: true, pro: true, vip: true } },
      updatedAt: '2026-02-02T00:00:00.000Z',
    }
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => newData,
    } as Response)
    await refreshPlanFeatures()
    expect(getPlanFeatureMatrix()).toEqual(newData)
    expect(JSON.parse(localStorage.getItem('plan_features_cache')!)).toEqual(newData)
  })

  it('refreshPlanFeatures nhận 304 Not Modified → giữ nguyên dữ liệu cũ', async () => {
    const { refreshPlanFeatures, getPlanFeatureMatrix } = await import('./planFeatures')
    const before = getPlanFeatureMatrix()
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 304 } as Response)
    await refreshPlanFeatures()
    expect(getPlanFeatureMatrix()).toEqual(before)
  })

  it('refreshPlanFeatures HTTP lỗi → giữ nguyên dữ liệu cũ, không throw', async () => {
    const { refreshPlanFeatures, getPlanFeatureMatrix } = await import('./planFeatures')
    const before = getPlanFeatureMatrix()
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500 } as Response)
    await expect(refreshPlanFeatures()).resolves.toBeUndefined()
    expect(getPlanFeatureMatrix()).toEqual(before)
  })

  it('refreshPlanFeatures mất mạng (fetch reject) → không throw, giữ dữ liệu cũ', async () => {
    const { refreshPlanFeatures, getPlanFeatureMatrix } = await import('./planFeatures')
    const before = getPlanFeatureMatrix()
    vi.mocked(fetch).mockRejectedValue(new Error('network down'))
    await expect(refreshPlanFeatures()).resolves.toBeUndefined()
    expect(getPlanFeatureMatrix()).toEqual(before)
  })
})

// Đóng vai mở cho mọi tài khoản, nhưng CSDL đang chạy vẫn giữ dòng "free = tắt" từ thời bán gói
// (migration 0024). Chỉ coi là admin TẮT khi mọi gói đều tắt.
describe('isFeatureOnForAnyPlan — công tắc chung, không xét gói', () => {
  async function voiCo(flags: Record<string, boolean> | undefined) {
    localStorage.setItem(
      'plan_features_cache',
      JSON.stringify({
        catalog: [],
        flags: flags ? { dialogue_roleplay: flags } : {},
        updatedAt: '2026-12-26T00:00:00.000Z',
      }),
    )
    vi.resetModules()
    const { isFeatureOnForAnyPlan } = await import('./planFeatures')
    return isFeatureOnForAnyPlan('dialogue_roleplay')
  }

  it('dòng cũ "free tắt, vip bật" → vẫn bật cho mọi người', async () => {
    expect(await voiCo({ free: false, vip: true })).toBe(true)
  })
  it('admin tắt ở mọi gói → tắt', async () => {
    expect(await voiCo({ free: false, vip: false })).toBe(false)
  })
  it('chưa tải được ma trận → bật', async () => {
    expect(await voiCo(undefined)).toBe(true)
  })
})
