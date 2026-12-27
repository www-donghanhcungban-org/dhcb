import { expect, it, vi } from 'vitest'
import { initSentryServer } from './sentry.js'
const init = vi.hoisted(() => vi.fn())
vi.mock('@sentry/node', () => ({ init }))
it('SDK không gửi mã huỷ trong request, breadcrumb hoặc lỗi', () => {
  vi.stubEnv('SENTRY_DSN', 'fake')
  try {
    initSentryServer()
    const options = init.mock.calls[0]![0]
    const url = 'https://example.test/api/email-unsubscribe?token=synthetic'
    const event = options.beforeSend({
      request: { url, query_string: 'token=synthetic' },
      breadcrumbs: [{ data: { url } }],
      exception: { values: [{ value: url }] },
    })
    expect(JSON.stringify(event)).not.toContain('synthetic')
    expect(JSON.stringify(event)).toContain('/api/email-unsubscribe')
    expect(options.beforeSend({ message: 'unrelated' })).toEqual({ message: 'unrelated' })
  } finally {
    vi.unstubAllEnvs()
  }
})
