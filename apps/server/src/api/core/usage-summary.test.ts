// Test /api/usage-summary — trả số lượt AI còn lại HÔM NAY cho client.
// Tài khoản không bị giới hạn lượt: chỉ đếm số đã dùng của đúng ngày + đúng môn. Kiểm cả nhánh lỗi DB.
import { describe, it, expect, beforeEach, vi } from 'vitest'

const authState: { user: { userId: string } | null } = { user: { userId: 'user-1' } }
let rateLimitOk = true
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => rateLimitOk,
  validateAuth: async () => authState.user,
  logSecurityEvent: () => {},
}))

let verified = true
vi.mock('@dhcb/core-billing/usage', () => ({
  DEFAULT_SUBJECT: 'english',
  UNVERIFIED_DAILY_LIMIT: 30,
  VERIFIED_DAILY_LIMIT: 365,
  isContactVerified: async () => verified,
  AI_USAGE_COLUMNS: ['chat_count', 'writing_count'],
}))

vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: vi.fn() }))

import handler from './usage-summary.js'
import { getPgPool } from '@dhcb/core-db/pgPool'

const mockedGetPool = vi.mocked(getPgPool)
const query = vi.fn()

beforeEach(() => {
  authState.user = { userId: 'user-1' }
  rateLimitOk = true
  verified = true
  query.mockReset()
  mockedGetPool.mockReturnValue({ query } as unknown as ReturnType<typeof getPgPool>)
})

describe('GET /api/usage-summary', () => {
  it('OPTIONS → 204', async () => {
    const res = await handler(
      new Request('http://localhost/api/usage-summary', { method: 'OPTIONS' }),
    )
    expect(res.status).toBe(204)
  })

  it('method khác GET → 405', async () => {
    const res = await handler(new Request('http://localhost/api/usage-summary', { method: 'POST' }))
    expect(res.status).toBe(405)
  })

  it('vượt rate limit → 429', async () => {
    rateLimitOk = false
    const res = await handler(new Request('http://localhost/api/usage-summary'))
    expect(res.status).toBe(429)
  })

  it('chưa đăng nhập → 401', async () => {
    authState.user = null
    const res = await handler(new Request('http://localhost/api/usage-summary'))
    expect(res.status).toBe(401)
  })

  it('đã xác minh → trần 365 và thống kê thật', async () => {
    query.mockResolvedValue({ rows: [{ used: '20' }] })
    const res = await handler(new Request('http://localhost/api/usage-summary'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      plan: 'vip',
      unlimited: false,
      verified: true,
      usedToday: 20,
      freeWeeklyCredit: 345,
      freeWeeklyCap: 365,
    })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  // Hồi quy (audit 2026-08-12): truy vấn HIỂN THỊ phải lọc `subject` GIỐNG hàm SQL enforce
  // (consume_usage_total lọc `subject = p_subject`, migration 0029). Thiếu bộ lọc này thì khi
  // có môn thứ 2 (ADR-0001), UI cộng lượt của MỌI môn → hiện ít hơn số server thật sự cho phép.
  it('truy vấn LỌC theo ngày + subject, khớp hàm SQL enforce', async () => {
    query.mockResolvedValue({ rows: [{ used: '1' }] })
    await handler(new Request('http://localhost/api/usage-summary'))
    const [sql, params] = query.mock.calls[0] as [string, unknown[]]
    expect(sql).toMatch(/subject\s*=\s*\$3/)
    expect(sql).not.toContain('$2::date') // daily_usage.day là TEXT trong schema/migration thật
    expect(params).toEqual(['user-1', expect.any(String), 'english'])
  })

  it('lỗi DB → fail-open, vẫn 200 và KHÔNG bịa con số (credit = null)', async () => {
    query.mockRejectedValue(new Error('db down'))
    const res = await handler(new Request('http://localhost/api/usage-summary'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ plan: null, freeWeeklyCredit: null, freeWeeklyCap: 0 })
  })
})

it('dùng quá trần → còn 0, không âm', async () => {
  query.mockResolvedValue({ rows: [{ used: '9999' }] })
  const res = await handler(new Request('http://localhost/api/usage-summary'))
  expect(await res.json()).toEqual({
    plan: 'vip',
    unlimited: false,
    verified: true,
    usedToday: 9999,
    freeWeeklyCredit: 0,
    freeWeeklyCap: 365,
  })
})

it.each(['NaN', '-1', '1.5', '9007199254740992'])(
  'thống kê hỏng %s không biến thành số lượt bịa',
  async (used) => {
    query.mockResolvedValue({ rows: [{ used }] })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const res = await handler(new Request('http://localhost/api/usage-summary'))
    expect(await res.json()).toEqual({ plan: null, freeWeeklyCredit: null, freeWeeklyCap: 0 })
    warn.mockRestore()
  },
)

it('chưa xác minh email → trả số còn lại trên hạn mức 30, không âm', async () => {
  verified = false
  query.mockResolvedValue({ rows: [{ used: '99' }] })
  const res = await handler(new Request('http://localhost/api/usage-summary'))
  expect(await res.json()).toEqual({
    plan: 'free',
    unlimited: false,
    verified: false,
    usedToday: 99,
    freeWeeklyCredit: 0,
    freeWeeklyCap: 30,
  })
})
