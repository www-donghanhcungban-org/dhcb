import { afterEach, expect, it, vi } from 'vitest'

const sentry = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn() }))
vi.mock('@sentry/react', () => sentry)
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it.each(['', 'https://k@o0.ingest.sentry.io/0'])(
  'không nạp hoặc gửi lỗi qua SDK dù DSN là %s',
  async (dsn) => {
    vi.stubEnv('VITE_SENTRY_DSN', dsn)
    const send = vi.fn()
    vi.stubGlobal('fetch', send)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { captureException } = await import('./errorTracking')
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('synthetic-private') }))
    captureException('render')
    captureException('network')
    captureException('response')
    expect(warn.mock.calls).toEqual([
      ['Không hiển thị được màn hình'],
      ['Không kết nối được dịch vụ AI'],
      ['Phản hồi AI không đúng định dạng'],
    ])
    expect(sentry.init).not.toHaveBeenCalled()
    expect(sentry.captureException).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  },
)
