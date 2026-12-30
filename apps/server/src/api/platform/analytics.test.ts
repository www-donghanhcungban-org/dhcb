import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: vi.fn() }))
const authState: { user: { userId: string } | null } = { user: null }
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => true,
  validateAuth: async () => authState.user,
}))

import handler from './analytics.js'
import { getPgPool } from '@dhcb/core-db/pgPool'

const mockedGetPool = vi.mocked(getPgPool)
const query = vi.fn()

beforeEach(() => {
  query.mockReset()
  query.mockResolvedValue({ rows: [] })
  mockedGetPool.mockReturnValue({ query } as unknown as ReturnType<typeof getPgPool>)
  authState.user = null
})

function makeRequest(body?: unknown, withAuth = false): Request {
  return new Request('http://localhost/api/analytics', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(withAuth ? { Authorization: 'Bearer x' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe('/api/analytics', () => {
  it('event ngoài whitelist → 400, không ghi DB', async () => {
    const resp = await handler(makeRequest({ event: 'not_a_real_event' }))
    expect(resp.status).toBe(400)
    expect(query).not.toHaveBeenCalled()
  })

  it.each([false, true])(
    'giữ phản hồi cũ nhưng không lưu sự kiện, đăng nhập = %s',
    async (signedIn) => {
      if (signedIn) authState.user = { userId: 'user-1' }
      const resp = await handler(
        makeRequest(
          { event: 'share_click', path: '/private', refCode: 'private', utmSource: 'private' },
          signedIn,
        ),
      )
      expect(resp.status).toBe(200)
      expect(await resp.json()).toEqual({ ok: true })
      expect(query).not.toHaveBeenCalled()
    },
  )

  it('signup/first_session_done/day2_return KHÔNG còn nhận từ client (suy ra ở server) → 400', async () => {
    for (const event of ['signup', 'first_session_done', 'day2_return']) {
      const resp = await handler(makeRequest({ event }, true))
      expect(resp.status).toBe(400)
    }
    expect(query).not.toHaveBeenCalled()
  })

  it('field optional thiếu vẫn trả thành công, không ghi', async () => {
    const resp = await handler(makeRequest({ event: 'cta_click' }))
    expect(resp.status).toBe(200)
    expect(query).not.toHaveBeenCalled()
  })

  it('method khác POST → 405', async () => {
    const resp = await handler(new Request('http://localhost/api/analytics', { method: 'GET' }))
    expect(resp.status).toBe(405)
  })
})
