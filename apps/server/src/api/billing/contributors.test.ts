import { beforeEach, describe, expect, it, vi } from 'vitest'

let allowed = true
const query = vi.fn()
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: () => ({ query }) }))
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => allowed,
  logSecurityEvent: () => {},
}))

import handler from './contributors.js'

const call = (method = 'GET') =>
  handler(new Request('http://localhost/api/contributors', { method }))

beforeEach(() => {
  allowed = true
  query.mockReset()
})

describe('/api/contributors', () => {
  it('chỉ trả dòng không ẩn, không lộ mã giao dịch', async () => {
    const rows = [{ name: 'N*** A***', amountVnd: 50_000, date: '2026-12-26' }]
    query.mockResolvedValue({ rows })
    const res = await call()
    expect(await res.json()).toEqual({ contributors: rows })
    const sql = String(query.mock.calls[0]![0])
    expect(sql).toContain('where not hidden')
    expect(sql).not.toContain('provider_txn_id')
  })
  it('OPTIONS, sai method, quá giới hạn', async () => {
    expect((await call('OPTIONS')).status).toBe(204)
    expect((await call('POST')).status).toBe(405)
    allowed = false
    expect((await call()).status).toBe(429)
    expect(query).not.toHaveBeenCalled()
  })
  it('CSDL lỗi → 503, không bịa danh sách rỗng', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    query.mockRejectedValue(new Error('db down'))
    expect((await call()).status).toBe(503)
  })
})
