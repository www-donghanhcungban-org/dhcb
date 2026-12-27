// preloader.test.ts — nạp trước từ điển là "cố gắng": lỗi không được lọt thành unhandled
// rejection và không được khoá cờ `learn` cả phiên (changelog 0525).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { preloadLearnData } from './preloader'
import { preloadFlags } from './preloadState'

const loadCurriculum = vi.fn<() => Promise<void>>()

const marker = vi.fn<() => string | null>()
const cached = vi.fn<() => ArrayBuffer | null>()
vi.mock('./audioCache', () => ({
  audioCacheKey: (text: string) => text,
  getAudioBuffer: () => cached(),
}))
vi.mock('./tts', () => ({ getVoicePref: () => 'Kore' }))
vi.mock('./vocab', () => ({ getLearnedWords: () => new Set() }))
vi.mock('./curriculum', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./curriculum')>()),
  loadCurriculum: () => loadCurriculum(),
  getDailySpeed: () => 5,
  getSkippedToday: () => new Set(),
}))
vi.mock('@core/authHeader', () => ({ getStoredToken: () => marker(), getAuthHeader: () => ({}) }))
const pool = Array.from({ length: 8 }, (_, i) => ({
  word: 'word' + i,
  ex_en: 'example' + i,
  pos: 'n',
  vi: '',
  ex_vi: '',
}))
afterEach(() => {
  vi.unstubAllGlobals()
})

beforeEach(() => {
  loadCurriculum.mockReset()
  marker.mockReset().mockReturnValue('session:one')
  cached.mockReset().mockReturnValue(null)
  preloadFlags.learn = false
})

describe('preloadLearnData', () => {
  it('429 dừng sau cặp đầu', async () => {
    const post = vi.fn(async () => new Response(null, { status: 429 }))
    vi.stubGlobal('fetch', post)
    await preloadLearnData('u1', pool)
    expect(post).toHaveBeenCalledTimes(2)
  })
  it('đổi phiên sau POST thứ hai thì không tải tệp âm hoặc gửi cặp tiếp theo', async () => {
    let calls = 0
    const request = vi.fn(async () => {
      if (++calls === 2) marker.mockReturnValue('session:two')
      return Response.json({ audio_url: '/audio' })
    })
    vi.stubGlobal('fetch', request)
    await preloadLearnData('u1', pool)
    expect(request).toHaveBeenCalledTimes(2)
    expect(cached).toHaveBeenCalledTimes(2)
  })
  it('đổi phiên trong lúc đọc kho thì không gửi bằng phiên mới', async () => {
    const post = vi.fn()
    vi.stubGlobal('fetch', post)
    cached.mockImplementationOnce(() => {
      marker.mockReturnValue('session:two')
      return null
    })
    await preloadLearnData('u1', pool)
    expect(post).not.toHaveBeenCalled()
  })
  it('chỉ đọc kho 5 từ của cấp đang học và câu ví dụ, không gửi khi đủ âm', async () => {
    const post = vi.fn()
    vi.stubGlobal('fetch', post)
    cached.mockReturnValue(new ArrayBuffer(1))
    await preloadLearnData('u1', pool)
    expect(cached).toHaveBeenCalledTimes(10)
    expect(post).not.toHaveBeenCalled()
  })
  it('khách không nạp âm', async () => {
    marker.mockReturnValue(null)
    await preloadLearnData('u1', pool)
    expect(cached).not.toHaveBeenCalled()
  })
  it('từ điển lỗi → resolve (không ném), mở khoá để lần sau nạp lại', async () => {
    loadCurriculum.mockRejectedValueOnce(new Error('HTTP 503'))
    await expect(preloadLearnData('u1')).resolves.toBeUndefined()
    expect(preloadFlags.learn).toBe(false)

    loadCurriculum.mockResolvedValueOnce(undefined)
    await preloadLearnData('u1')
    expect(loadCurriculum).toHaveBeenCalledTimes(2)
  })

  it('đang nạp/đã nạp → không gọi lại', async () => {
    preloadFlags.learn = true
    await preloadLearnData('u1')
    expect(loadCurriculum).not.toHaveBeenCalled()
  })
})
