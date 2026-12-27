import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DictEntry } from '../../types'
import { SRSReview } from './SRSReview'

const state = vi.hoisted(() => ({ cached: 0, signedIn: false, preload: vi.fn() }))
vi.mock('../../context/useAuth', () => ({
  useAuth: () => ({ user: { id: 'test' }, isGuest: !state.signedIn }),
}))
vi.mock('../WordCard', () => ({ default: () => null }))
vi.mock('../../lib/srs', () => ({
  getDueWords: (_uid: string, pool: DictEntry[]) => pool,
  getSRSStats: () => ({ total: 0 }),
  SRS_SESSION_CAP: 10,
  syncSrsFromIndexedDB: async () => {},
}))
vi.mock('../../lib/srsPreloader', () => ({
  getSrsOfflineAudioStatus: async () => ({
    totalDue: 8,
    cachedCount: state.cached,
    isFullyPrepared: state.cached === 8,
    wordCount: 1,
    voiceCount: 4,
    isLookahead: false,
  }),
  preloadSrsAudio: state.preload,
}))

const host = document.createElement('div')
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  root = createRoot(host)
  state.signedIn = false
  state.cached = 0
  state.preload.mockReset()
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})
async function mount(pool = [{ word: 'apple' } as DictEntry]) {
  await act(async () =>
    root.render(<SRSReview uid="test" isA pool={pool} levelPool={pool} onUpdate={() => {}} />),
  )
}
async function offline() {
  await act(async () => {
    window.dispatchEvent(new Event('offline'))
  })
}
it.each([0, 7, 8])('mất mạng khi đã lưu %i/8 tệp', async (count) => {
  state.cached = count
  await mount()
  await offline()
  expect(host.textContent).toContain(`${count}/8`)
  expect(host.textContent?.includes('sẵn sàng')).toBe(count === 8)
})
it('khách thấy hướng dẫn đăng nhập, không có nút tải', async () => {
  await mount()
  expect(host.textContent).toMatch(/đăng nhập/i)
  expect(host.textContent).not.toContain('Tải ngay')
  expect(state.preload).not.toHaveBeenCalled()
})
it('đã xử lý 8 tệp nhưng chỉ lưu được 7, tải lại mới đủ', async () => {
  state.signedIn = true
  await mount()
  for (const cached of [7, 8]) {
    state.preload.mockImplementationOnce(async () => {
      state.cached = cached
      return { done: 8, total: 8, stopped: false }
    })
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Tải ngay')
    expect(button).toBeDefined()
    await act(async () => button?.click())
    expect(host.textContent).toContain(`${cached}/8`)
    expect(host.textContent?.includes('sẵn sàng')).toBe(cached === 8)
  }
})
it('không có thẻ thì không báo sẵn sàng hoặc hiện nút tải', async () => {
  await mount([])
  expect(host.textContent).not.toMatch(/sẵn sàng|Tải ngay/)
})

it('đọc lại kho khi tải lỗi và cho phép thử lại', async () => {
  state.signedIn = true
  await mount()
  state.preload.mockImplementationOnce(async () => {
    state.cached = 7
    throw new Error('Không đọc được kho')
  })
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Tải ngay')
  await act(async () => button?.click())
  expect(host.textContent).toContain('7/8')
  expect(host.textContent).toContain('Tải ngay')
  expect(host.textContent).not.toContain('sẵn sàng')
})
