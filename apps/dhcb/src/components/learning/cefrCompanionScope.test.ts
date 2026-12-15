import { describe, expect, it, vi } from 'vitest'
import { createCefrScopeStore } from './cefrCompanionScope'

describe('phạm vi hộp trợ giúp CEFR', () => {
  it('mặc định đóng, huỷ đăng ký khi chuyển sang thi', () => {
    const store = createCefrScopeStore()
    const watch = vi.fn()
    const unsubscribe = store.subscribe(watch)
    expect(store.get()).toBeNull()
    const reset = store.enable({ route: 'r', account: 'u', mode: 'grammar', identity: 'g1' })
    expect(store.get()?.mode).toBe('grammar')
    reset()
    expect(store.get()).toBeNull()
    expect(watch).toHaveBeenCalledTimes(2)
    unsubscribe()
    store.enable({ route: 'r', account: 'u', mode: 'roadmap', identity: 'roadmap' })
    expect(watch).toHaveBeenCalledTimes(2)
  })

  it('cleanup của bài cũ không thể xoá đăng ký của bài mới', () => {
    const store = createCefrScopeStore()
    const old = store.enable({ route: 'r', account: 'u', mode: 'vocabulary', identity: 'a' })
    const active = store.enable({ route: 'r', account: 'u', mode: 'vocabulary', identity: 'b' })
    old()
    expect(store.get()?.identity).toBe('b')
    active()
    expect(store.get()).toBeNull()
  })
})
