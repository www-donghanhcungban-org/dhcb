import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ authorized: true, allowed: true, query: vi.fn() }))
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => state.allowed,
  validateAuth: async () => (state.authorized ? { userId: 'user-1' } : null),
  logSecurityEvent: () => {},
}))
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: () => ({ query: state.query }) }))
vi.mock('../_lib/referral.js', () => ({ rewardReferralIfEligible: vi.fn() }))

import handler from './evidence.js'

describe('ngừng bằng chứng của bốn môn', () => {
  beforeEach(() => {
    state.authorized = true
    state.allowed = true
    state.query.mockReset()
  })

  it.each(['mathematics', 'physics', 'chemistry', 'biology'])(
    'không đọc hoặc ghi dữ liệu cũ của %s',
    async (subjectId) => {
      const url = `http://localhost/api/learning/evidence?subjectId=${subjectId}`
      expect((await handler(new Request(url))).status).toBe(410)
      expect((await handler(new Request(url, { method: 'POST', body: '{}' }))).status).toBe(410)
      expect(state.query).not.toHaveBeenCalled()
    },
  )

  it('vẫn yêu cầu đăng nhập và áp dụng giới hạn', async () => {
    state.authorized = false
    expect((await handler(new Request('http://localhost/api/learning/evidence'))).status).toBe(401)
    state.allowed = false
    expect((await handler(new Request('http://localhost/api/learning/evidence'))).status).toBe(429)
    expect(state.query).not.toHaveBeenCalled()
  })

  it('OPTIONS được hỗ trợ, phương thức khác bị từ chối, action lạ không ghi dữ liệu', async () => {
    const url = 'http://localhost/api/learning/evidence'
    expect((await handler(new Request(url, { method: 'OPTIONS' }))).status).toBe(204)
    expect((await handler(new Request(url, { method: 'PUT' }))).status).toBe(405)
    const invalid = await handler(new Request(`${url}?action=other`, { method: 'POST' }))
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ code: 'BAD_ACTION' })
    expect(state.query).not.toHaveBeenCalled()
  })
})
