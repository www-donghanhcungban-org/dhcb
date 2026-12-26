import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const limit = { ok: true }
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => limit.ok,
  logSecurityEvent: () => {},
}))

import handler from './support-info.js'
import { extractPaymentCode, SUPPORT_TRANSFER_NOTE } from '@dhcb/core-billing/sepay'

const get = (method = 'GET') =>
  handler(new Request('http://localhost/api/support-info', { method }))

beforeEach(() => {
  limit.ok = true
  vi.stubEnv('SEPAY_BANK_ACCOUNT', '0123456789')
  vi.stubEnv('SEPAY_BANK_CODE', 'MBBank')
})
afterEach(() => vi.unstubAllEnvs())

describe('/api/support-info', () => {
  it('trả thông tin chuyển khoản, không cần đăng nhập', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      bankAccount: '0123456789',
      bankName: 'MBBank',
      transferNote: SUPPORT_TRANSFER_NOTE,
    })
  })

  it('thiếu cấu hình → 503', async () => {
    vi.stubEnv('SEPAY_BANK_ACCOUNT', '')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await get()).status).toBe(503)
  })

  it('chặn phương thức lạ và gọi quá nhiều', async () => {
    expect((await get('POST')).status).toBe(405)
    limit.ok = false
    expect((await get()).status).toBe(429)
  })

  it('nội dung chuyển khoản không bao giờ khớp nhầm thành mã đơn VIP', () => {
    expect(extractPaymentCode(SUPPORT_TRANSFER_NOTE)).toBeNull()
    // Ngân hàng hay bỏ dấu cách và nối thêm chữ vào nội dung.
    expect(
      extractPaymentCode(`${SUPPORT_TRANSFER_NOTE.replaceAll(' ', '')}FT24ABCDEFGH`),
    ).toBeNull()
  })
})
