import { expect, it, vi } from 'vitest'
import { initSentryServer, captureServerException } from './sentry.js'
const init = vi.hoisted(() => vi.fn())
const captureMessage = vi.hoisted(() => vi.fn())
vi.mock('@sentry/node', () => ({ init, captureMessage }))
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
    const privateData = 'synthetic-private'
    expect(
      options.beforeSend({
        message: privateData,
        request: { headers: { cookie: privateData } },
        user: { email: privateData },
        breadcrumbs: [{ message: privateData }],
        extra: { token: privateData },
        contexts: { data: privateData },
        exception: { values: [{ value: privateData }] },
      }),
    ).toEqual({ level: 'error', message: 'server-error' })
    captureServerException(new Error(privateData), { path: '/private/' + privateData })
    captureServerException(new Error(privateData), {
      context: 'vapid-leaked-key',
      token: privateData,
    })
    expect(captureMessage.mock.calls).toEqual([
      ['server-error', 'error'],
      ['vapid-leaked-key', 'error'],
    ])
    expect(
      options.beforeSend({ message: 'vapid-leaked-key', request: { data: privateData } }),
    ).toEqual({ level: 'error', message: 'vapid-leaked-key' })
  } finally {
    vi.unstubAllEnvs()
  }
})
