import { describe, expect, it, vi, beforeEach } from 'vitest'

const query = vi.hoisted(() => vi.fn(async () => ({ rows: [] })))
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: () => ({ query }) }))
vi.mock('@dhcb/core-auth/security', () => ({ checkRateLimit: async () => true }))
vi.mock('@dhcb/core-http/http', () => ({ getClientIp: () => '1.2.3.4' }))

import handler from './email-unsubscribe.js'

const TOKEN = '3f1c2a9e-5b7d-4c10-9a1e-2d6f8b4c0a11'
const call = (method: string, token: string) =>
  handler(new Request(`http://localhost/api/email-unsubscribe?token=${token}`, { method }))

describe('huỷ nhận thư nhắc học', () => {
  beforeEach(() => query.mockClear())

  it('GET chỉ hỏi lại, không đổi dữ liệu (trình quét thư tự mở liên kết)', async () => {
    const res = await call('GET', TOKEN)
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<form method="post"')
    expect(query).not.toHaveBeenCalled()
  })

  it('POST huỷ đúng theo mã', async () => {
    expect((await call('POST', TOKEN)).status).toBe(200)
    expect(query).toHaveBeenCalledWith(expect.stringContaining('unsubscribed_at'), [TOKEN])
  })

  it.each(['', 'abc', '"><script>'])('mã sai (%j) → 400, không đụng CSDL', async (bad) => {
    expect((await call('POST', encodeURIComponent(bad))).status).toBe(400)
    expect(query).not.toHaveBeenCalled()
  })

  it('phương thức khác → 405', async () => {
    expect((await call('DELETE', TOKEN)).status).toBe(405)
  })
})
