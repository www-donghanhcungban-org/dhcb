import { describe, expect, it, vi } from 'vitest'

const getPgPool = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool }))
vi.mock('@dhcb/core-auth/security', () => ({ getCorsHeaders: () => ({}), SECURITY_HEADERS: {} }))

import handler from './checkout.js'

const call = (method: string) => handler(new Request('http://localhost/api/checkout', { method }))

describe('/api/checkout đã ngừng bán', () => {
  it('POST → 410 kèm lời giải thích, không chạm CSDL', async () => {
    const res = await call('POST')
    expect(res.status).toBe(410)
    expect(((await res.json()) as { error: string }).error).toContain('miễn phí')
    expect(getPgPool).not.toHaveBeenCalled()
  })

  it('OPTIONS → 204, phương thức khác → 405', async () => {
    expect((await call('OPTIONS')).status).toBe(204)
    expect((await call('GET')).status).toBe(405)
  })
})
