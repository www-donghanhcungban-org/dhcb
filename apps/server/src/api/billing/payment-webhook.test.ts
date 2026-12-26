// Test webhook SePay — trọng tâm CHỐNG TRÙNG và KIỂM TRA SỐ TIỀN (đây là chỗ đụng tiền thật).

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'

vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: vi.fn() }))
vi.mock('@dhcb/core-auth/security', () => ({ logSecurityEvent: vi.fn() }))
const granted: { calls: { userId: string; plan: string; days: number }[]; failNext: boolean } = {
  calls: [],
  failNext: false,
}
vi.mock('@dhcb/core-billing/planGrant', () => ({
  grantPlanDays: async (userId: string, plan: string, days: number) => {
    if (granted.failNext) {
      granted.failNext = false
      throw new Error('grant failed')
    }
    granted.calls.push({ userId, plan, days })
    return { plan, planExpiresAt: new Date() }
  },
}))

import handler from './payment-webhook.js'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { logSecurityEvent } from '@dhcb/core-auth/security'

const mockedGetPool = vi.mocked(getPgPool)
const query = vi.fn()
const API_KEY = 'sepay-test-key'

// withTransaction() lấy client qua pool.connect() rồi tự gọi 'begin'/'commit'/'rollback' — những
// câu lệnh transaction đó không nằm trong kịch bản mockResolvedValueOnce của từng test (vốn chỉ
// mô phỏng SELECT/UPDATE nghiệp vụ), nên chặn riêng và cho qua ngay, còn lại uỷ quyền cho `query`
// dùng chung để giữ nguyên thứ tự mock các test đã viết trước khi có transaction.
const client = {
  query: vi.fn((sql: string, params?: unknown[]) => {
    if (sql === 'begin' || sql === 'commit' || sql === 'rollback') {
      return Promise.resolve({ rows: [], rowCount: 0 })
    }
    return query(sql, params)
  }),
  release: vi.fn(),
}

function makeRequest(body: unknown, apiKey: string | null = API_KEY): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (apiKey) headers.authorization = `Apikey ${apiKey}`
  return new Request('http://localhost/api/payment-webhook', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

const PENDING_PAYMENT = {
  id: 'payment-1',
  user_id: 'user-1',
  plan: 'pro',
  cycle: 'month',
  amount_vnd: 40_000,
  status: 'pending',
  years: 1,
}

beforeEach(() => {
  query.mockReset()
  client.query.mockClear()
  client.release.mockClear()
  mockedGetPool.mockReturnValue({
    query,
    connect: () => Promise.resolve(client),
  } as unknown as ReturnType<typeof getPgPool>)
  granted.calls = []
  granted.failNext = false
  vi.mocked(logSecurityEvent).mockClear()
  process.env.SEPAY_WEBHOOK_API_KEY = API_KEY
})

afterEach(() => {
  delete process.env.SEPAY_WEBHOOK_API_KEY
})

describe('/api/payment-webhook', () => {
  it('sai/thiếu API key → 401, không đụng DB', async () => {
    const resp = await handler(makeRequest({ id: 1, transferAmount: 40_000 }, 'sai-khoa'))
    expect(resp.status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })

  it('transferType=out (tiền ra) → success:true, bỏ qua, không đụng DB', async () => {
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'out', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(await resp.json()).toEqual({ success: true })
    expect(query).not.toHaveBeenCalled()
  })

  it('nội dung không chứa mã nào → success:true, không cấp gói', async () => {
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'in', transferAmount: 40_000, content: 'chuyen tien' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
  })

  it('khoản đóng góp → chỉ lưu tên ĐÃ CHE, không lưu tên thật hay nội dung', async () => {
    query.mockResolvedValue({ rows: [] })
    const resp = await handler(
      makeRequest({
        id: 7,
        transferType: 'in',
        transferAmount: 50_000,
        content: 'UNG HO CONG DONG TEN NGUYEN AN HET FT99',
      }),
    )
    expect(resp.status).toBe(200)
    expect(query).toHaveBeenCalledTimes(1)
    expect(String(query.mock.calls[0]![0])).toContain('on conflict (provider_txn_id) do nothing')
    expect(query.mock.calls[0]![1]).toEqual(['7', 'N*** A***', 50_000])
    expect(JSON.stringify(vi.mocked(logSecurityEvent).mock.calls)).not.toContain('NGUYEN')
    expect(granted.calls).toEqual([])
  })

  it('CSDL lỗi khi ghi đóng góp → ném để SePay gửi lại', async () => {
    query.mockRejectedValue(new Error('db down'))
    await expect(
      handler(
        makeRequest({
          id: 7,
          transferType: 'in',
          transferAmount: 1,
          content: 'UNG HO CONG DONG',
        }),
      ),
    ).rejects.toThrow('db down')
  })

  it('mã không khớp đơn nào trong DB → success:true, không cấp gói', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
  })

  it('đơn hết hạn NHƯNG còn trong ân hạn 24h (chuyển khoản chậm) → vẫn cấp gói', async () => {
    const justExpired = new Date(Date.now() - 60 * 60 * 1000) // hết hạn 1 giờ trước
    query
      .mockResolvedValueOnce({ rows: [{ ...PENDING_PAYMENT, expires_at: justExpired }] })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ user_id: 'user-1', plan: 'pro', cycle: 'month', years: 1 }],
      })
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toHaveLength(1)
  })

  it('đơn ĐÃ paid, CÙNG mã giao dịch (webhook lặp) → success:true, không cấp gói lần 2, không ghi gì', async () => {
    query.mockResolvedValueOnce({
      rows: [{ ...PENDING_PAYMENT, status: 'paid', provider_txn_id: '1' }],
    })
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
    expect(query).toHaveBeenCalledTimes(1)
    // CSDL giả trả đủ cột dù câu SQL thiếu ⇒ phải canh câu SQL: thiếu cột này thì mọi lần gửi lặp
    // đều bị ghi nhầm thành khoản cần đối chiếu.
    expect(String(query.mock.calls[0]?.[0])).toMatch(/^select [^;]*\bprovider_txn_id\b[^;]* from /)
    expect(vi.mocked(logSecurityEvent)).not.toHaveBeenCalled()
  })

  it('đơn của tài khoản ĐÃ XOÁ (user_id null, changelog 0533) → ghi hàng chờ hoàn tiền (0546), log ORPHANED, không cấp gói, không update', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ ...PENDING_PAYMENT, user_id: null, status: 'expired' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
    expect(query).toHaveBeenCalledTimes(2)
    const [insertSql, insertParams] = query.mock.calls[1] as [string, unknown[]]
    expect(insertSql).toContain('insert into public.payment_refunds')
    expect(insertParams.slice(0, 4)).toEqual(['payment-1', '1', 40_000, 'account_deleted'])
    expect(query.mock.calls.some(([sql]) => String(sql).startsWith('update'))).toBe(false)
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith(
      'SEPAY_PAYMENT_ORPHANED',
      'sepay',
      expect.objectContaining({ paymentId: PENDING_PAYMENT.id, refundQueued: true }),
    )
  })

  it('đủ tiền, đơn pending → cấp đúng gói/số ngày, ghi provider_txn_id', async () => {
    query.mockResolvedValueOnce({ rows: [PENDING_PAYMENT] }).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ user_id: 'user-1', plan: 'pro', cycle: 'month' }],
    })
    const resp = await handler(
      makeRequest({ id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'pro', days: 30 }])
    const [sql, params] = query.mock.calls[1] as [string, unknown[]]
    expect(sql).toContain("status = 'pending'")
    expect(params).toEqual(['payment-1', '999'])
  })

  it('đủ tiền, đơn pending → cấp gói nhưng KHÔNG xác thực quyền sở hữu email', async () => {
    query.mockResolvedValueOnce({ rows: [PENDING_PAYMENT] }).mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ user_id: 'user-1', plan: 'pro', cycle: 'month' }],
    })
    const resp = await handler(
      makeRequest({ id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(query.mock.calls.map(([sql]) => String(sql)).join('\n')).not.toContain('email_verified')
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'pro', days: 30 }])
  })

  it('2 webhook song song cho cùng đơn: cái thứ 2 thấy rowCount=0 → KHÔNG cấp lần 2', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // request khác đã thắng UPDATE trước
      .mockResolvedValueOnce({
        // đọc lại: chính giao dịch này đã được ghi nhận bởi lần gửi song song
        rows: [{ user_id: 'user-1', status: 'paid', provider_txn_id: '999' }],
      })
    const resp = await handler(
      makeRequest({ id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
    // Thua race bình thường KHÔNG phải sự cố — không bắn cảnh báo mồ côi.
    expect(vi.mocked(logSecurityEvent)).not.toHaveBeenCalledWith(
      'SEPAY_PAYMENT_ORPHANED',
      expect.anything(),
      expect.anything(),
    )
  })

  it('đơn bị ẩn danh GIỮA select và update (chủ vừa xoá tài khoản) → hàng chờ hoàn tiền trong CÙNG transaction, log ORPHANED, không PII', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // `and user_id is not null` chặn update
      .mockResolvedValueOnce({ rows: [{ user_id: null, status: 'expired' }] }) // đọc lại: mất chủ
      .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
    const resp = await handler(
      makeRequest({ id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith('SEPAY_PAYMENT_ORPHANED', 'sepay', {
      paymentId: PENDING_PAYMENT.id,
      txnId: '999',
      transferAmount: 40_000,
      refundQueued: true,
      duplicate: false,
      stage: 'update',
    })
    const [recheckSql] = query.mock.calls[2] as [string]
    expect(recheckSql).toContain('select user_id, status, provider_txn_id from public.payments')
    // Ghi hàng chờ qua CLIENT của transaction (không phải pool) — commit cùng lúc.
    const clientSqls = client.query.mock.calls.map(([sql]) => String(sql))
    expect(clientSqls.some((sql) => sql.includes('insert into public.payment_refunds'))).toBe(true)
    expect(clientSqls).toContain('commit')
  })

  // ── Changelog 0546: người dùng tự huỷ đơn ("tôi chưa chuyển khoản") ─────────────────────────
  const CANCELLED = { ...PENDING_PAYMENT, status: 'cancelled' }

  it.each([
    { label: 'đúng số tiền, còn hạn', amount: 40_000, expires_at: null },
    { label: 'chuyển THIẾU', amount: 10_000, expires_at: null },
    {
      label: 'quá hạn + ân hạn (3 ngày sau)',
      amount: 40_000,
      expires_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
    },
  ])(
    'tiền về cho đơn ĐÃ HUỶ ($label) → KHÔNG cấp gói, KHÔNG update đơn, ghi hàng chờ hoàn đúng số tiền về',
    async ({ amount, expires_at }) => {
      query
        .mockResolvedValueOnce({ rows: [{ ...CANCELLED, expires_at }] })
        .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
      const resp = await handler(
        makeRequest({ id: 777, transferType: 'in', transferAmount: amount, code: 'ENVI7K2M9QRT' }),
      )
      expect(resp.status).toBe(200)
      expect(await resp.json()).toEqual({ success: true })
      expect(granted.calls).toEqual([])
      expect(query).toHaveBeenCalledTimes(2)
      const [sql, params] = query.mock.calls[1] as [string, unknown[]]
      expect(sql).toContain('insert into public.payment_refunds')
      expect(sql).toContain('on conflict (provider, provider_txn_id) do nothing')
      expect(params.slice(0, 4)).toEqual(['payment-1', '777', amount, 'cancelled_by_user'])
      expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith(
        'SEPAY_PAYMENT_CANCELLED_PAID',
        'sepay',
        expect.objectContaining({ paymentId: 'payment-1', txnId: '777', refundQueued: true }),
      )
    },
  )

  it('đơn đã huỷ RỒI chủ xoá tài khoản (user_id null) → lý do vẫn là "người dùng huỷ"', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ ...CANCELLED, user_id: null }] })
      .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
    await handler(
      makeRequest({ id: 5, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    const [, params] = query.mock.calls[1] as [string, unknown[]]
    expect(params[3]).toBe('cancelled_by_user')
  })

  it('lưu bằng chứng SePay cần cho hoàn tiền (mã tham chiếu, ngân hàng, TK nhận, thời gian) — KHÔNG lưu nội dung CK', async () => {
    query
      .mockResolvedValueOnce({ rows: [CANCELLED] })
      .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
    await handler(
      makeRequest({
        id: 92704,
        gateway: 'Vietcombank',
        transactionDate: '2026-10-09 14:02:37',
        accountNumber: '0123499999',
        code: null,
        content: 'NGUYEN VAN A chuyen tien ENVI7K2M9QRT',
        transferType: 'in',
        transferAmount: 40_000,
        referenceCode: 'MBVCB.3278907687',
      }),
    )
    const [, params] = query.mock.calls[1] as [string, unknown[]]
    expect(params).toEqual([
      'payment-1',
      '92704',
      40_000,
      'cancelled_by_user',
      'Vietcombank',
      'MBVCB.3278907687',
      '0123499999',
      '2026-10-09 14:02:37',
    ])
    expect(JSON.stringify(params)).not.toContain('NGUYEN')
  })

  it('trường bằng chứng lạ/quá dài KHÔNG làm hỏng payload — vẫn khớp đơn, trường đó thành null', async () => {
    query
      .mockResolvedValueOnce({ rows: [CANCELLED] })
      .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
    const resp = await handler(
      makeRequest({
        id: 8,
        transferType: 'in',
        transferAmount: 40_000,
        content: 'ENVI7K2M9QRT',
        gateway: 12345,
        referenceCode: 'x'.repeat(500),
      }),
    )
    expect(resp.status).toBe(200)
    const [, params] = query.mock.calls[1] as [string, unknown[]]
    expect(params.slice(4)).toEqual([null, null, null, null])
  })

  it('SePay gửi LẠI giao dịch đã vào hàng chờ (insert không thêm dòng) → 200, log đánh dấu trùng', async () => {
    query
      .mockResolvedValueOnce({ rows: [CANCELLED] })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
    const resp = await handler(
      makeRequest({ id: 777, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith(
      'SEPAY_PAYMENT_CANCELLED_PAID',
      'sepay',
      expect.objectContaining({ duplicate: true }),
    )
  })

  it.each([
    { amount: 40_000.6, recorded: 40_001 },
    { amount: -5, recorded: 0 },
  ])(
    'số tiền SePay bất thường ($amount) cho đơn đã huỷ → vẫn GHI hàng chờ ($recorded), không 500 làm mất dấu vết tiền',
    async ({ amount, recorded }) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      query
        .mockResolvedValueOnce({ rows: [CANCELLED] })
        .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
      const resp = await handler(
        makeRequest({ id: 31, transferType: 'in', transferAmount: amount, code: 'ENVI7K2M9QRT' }),
      )
      expect(resp.status).toBe(200)
      const [, params] = query.mock.calls[1] as [string, unknown[]]
      expect(params[2]).toBe(recorded)
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('payment_refunds'),
        expect.objectContaining({ paymentId: 'payment-1', rawAmount: amount }),
      )
      warn.mockRestore()
    },
  )

  it('payload sai schema → log CHỈ khoá + id giao dịch, KHÔNG log content/description (họ tên người chuyển)', async () => {
    const resp = await handler(
      makeRequest({
        id: 42,
        transferType: 'in',
        transferAmount: 'không phải số',
        content: 'NGUYEN VAN A chuyen tien',
        description: 'BankAPINotify NGUYEN VAN A',
      }),
    )
    expect(resp.status).toBe(200)
    expect(query).not.toHaveBeenCalled()
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith('SEPAY_WEBHOOK_BAD_PAYLOAD', 'sepay', {
      payloadType: 'object',
      keys: ['id', 'transferType', 'transferAmount', 'content', 'description'],
      txnId: '42',
    })
    expect(JSON.stringify(vi.mocked(logSecurityEvent).mock.calls)).not.toContain('NGUYEN')
  })

  it('ghi hàng chờ LỖI CSDL → ném (500) để SePay gửi lại, không trả success giả', async () => {
    query.mockResolvedValueOnce({ rows: [CANCELLED] }).mockRejectedValueOnce(new Error('db down'))
    await expect(
      handler(
        makeRequest({ id: 9, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
      ),
    ).rejects.toThrow('db down')
    expect(granted.calls).toEqual([])
  })

  it('ĐUA: người dùng huỷ GIỮA select (thấy pending) và update của webhook → không cấp gói, ghi hàng chờ trong transaction', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] }) // webhook thấy pending
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // update thua: đơn vừa thành cancelled
      .mockResolvedValueOnce({ rows: [{ user_id: 'user-1', status: 'cancelled' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'refund-1' }], rowCount: 1 })
    const resp = await handler(
      makeRequest({ id: 31, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
    const [, params] = query.mock.calls[3] as [string, unknown[]]
    expect(params.slice(0, 4)).toEqual(['payment-1', '31', 40_000, 'cancelled_by_user'])
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith(
      'SEPAY_PAYMENT_CANCELLED_PAID',
      'sepay',
      expect.objectContaining({ stage: 'update' }),
    )
  })

  it('đơn biến mất giữa select và update (không đọc lại được dòng) → coi như race, không log mồ côi', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({ rows: [] })
    const resp = await handler(
      makeRequest({ id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([])
    expect(vi.mocked(logSecurityEvent)).not.toHaveBeenCalledWith(
      'SEPAY_PAYMENT_ORPHANED',
      expect.anything(),
      expect.anything(),
    )
  })

  it('hai webhook chạy đồng thời và retry → chỉ cấp một lần, không xác thực email', async () => {
    let paid = false
    query.mockImplementation(async (sql: string) => {
      if (sql.startsWith('select'))
        return {
          rows: [
            {
              ...PENDING_PAYMENT,
              status: paid ? 'paid' : 'pending',
              provider_txn_id: paid ? '999' : null,
            },
          ],
        }
      if (sql.startsWith('update public.payments') && !paid) {
        paid = true
        return { rows: [PENDING_PAYMENT], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    })
    const payload = { id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }
    const responses = await Promise.all([
      handler(makeRequest(payload)),
      handler(makeRequest(payload)),
    ])
    expect(responses.map((r) => r.status)).toEqual([200, 200])
    expect((await handler(makeRequest(payload))).status).toBe(200)
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'pro', days: 30 }])
    expect(query.mock.calls.some(([sql]) => String(sql).includes('email_verified'))).toBe(false)
  })

  it('cấp gói lỗi → rollback; retry tiếp tục cấp đúng một lần', async () => {
    let paid = false
    const transactionSql: string[] = []
    query.mockImplementation(async (sql: string) => {
      if (sql.startsWith('select'))
        return { rows: [{ ...PENDING_PAYMENT, status: paid ? 'paid' : 'pending' }] }
      if (sql.startsWith('update public.payments') && !paid) {
        paid = true
        return { rows: [PENDING_PAYMENT], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    })
    mockedGetPool.mockReturnValue({
      query,
      connect: async () => ({
        release: vi.fn(),
        query: async (sql: string, params?: unknown[]) => {
          transactionSql.push(sql)
          if (sql === 'rollback') paid = false
          if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [], rowCount: 0 }
          return query(sql, params)
        },
      }),
    } as unknown as ReturnType<typeof getPgPool>)
    const payload = { id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }
    granted.failNext = true
    await expect(handler(makeRequest(payload))).rejects.toThrow('grant failed')
    expect(paid).toBe(false)
    expect(transactionSql).toContain('rollback')
    expect(transactionSql).not.toContain('commit')
    expect((await handler(makeRequest(payload))).status).toBe(200)
    expect(paid).toBe(true)
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'pro', days: 30 }])
    expect(transactionSql).toContain('commit')
  })

  it('UNIQUE violation provider_txn_id (23505) → coi như đã xử lý, success:true', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      .mockRejectedValueOnce({ code: '23505' })
    const resp = await handler(
      makeRequest({ id: 999, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(await resp.json()).toEqual({ success: true })
    expect(granted.calls).toEqual([])
  })

  it('cấp đúng số ngày theo cycle year (365)', async () => {
    query
      .mockResolvedValueOnce({
        rows: [{ ...PENDING_PAYMENT, plan: 'vip', cycle: 'year', amount_vnd: 500_000 }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ user_id: 'user-1', plan: 'vip', cycle: 'year', years: 1 }],
      })
    const resp = await handler(
      makeRequest({ id: 1, transferType: 'in', transferAmount: 500_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'vip', days: 365 }])
  })

  it('mua NHIỀU NĂM (years=3) → cấp đúng 3×365 ngày, không phải 365', async () => {
    query
      .mockResolvedValueOnce({
        rows: [{ ...PENDING_PAYMENT, plan: 'vip', cycle: 'year', amount_vnd: 1_050_000, years: 3 }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ user_id: 'user-1', plan: 'vip', cycle: 'year', years: 3 }],
      })
    const resp = await handler(
      makeRequest({
        id: 2,
        transferType: 'in',
        transferAmount: 1_050_000,
        content: 'ENVI7K2M9QRT',
      }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'vip', days: 1095 }])
  })

  it('years > 1 nhưng cycle KHÔNG phải year (dữ liệu lệch bất thường) → vẫn cấp đúng 1 chu kỳ, bỏ qua years', async () => {
    query
      .mockResolvedValueOnce({
        rows: [{ ...PENDING_PAYMENT, plan: 'pro', cycle: 'month', years: 3 }],
      })
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ user_id: 'user-1', plan: 'pro', cycle: 'month', years: 3 }],
      })
    const resp = await handler(
      makeRequest({ id: 3, transferType: 'in', transferAmount: 40_000, content: 'ENVI7K2M9QRT' }),
    )
    expect(resp.status).toBe(200)
    expect(granted.calls).toEqual([{ userId: 'user-1', plan: 'pro', days: 30 }])
  })
})

// Changelog 0773: khách chuyển khoản HAI LẦN cho cùng đơn — khoản thứ hai phải để lại dấu vết.
// Changelog 0777: chuyển thiếu/chuyển muộn cũng để lại một dòng "cần đối chiếu".
describe('/api/payment-webhook — tiền về mà không cấp gói được (0773, 0777)', () => {
  const ORDER_ID = 'payment-1'
  type Row = {
    status: string
    user_id: string | null
    provider_txn_id: string | null
    expires_at?: Date
  }

  /**
   * CSDL giả có trạng thái: UPDATE có điều kiện + UNIQUE của hàng chờ như Postgres. `holdSelects`
   * giữ các SELECT đầu tới khi đủ số request ⇒ mọi request đều thấy đơn `pending` rồi mới đua UPDATE.
   */
  function fakeDb(initial: Partial<Row> = {}, holdSelects = 0, otherOrderTxns: string[] = []) {
    const row: Row = { status: 'pending', user_id: 'user-1', provider_txn_id: null, ...initial }
    const refunds = new Map<string, { paymentId: string; amount: number; reason: string }>()
    let waiting: (() => void)[] = []
    let held = 0
    query.mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.startsWith('select id,')) {
        const snapshot = { ...PENDING_PAYMENT, ...row }
        if (held < holdSelects) {
          held += 1
          if (held < holdSelects) await new Promise<void>((resolve) => waiting.push(resolve))
          else {
            waiting.forEach((resolve) => resolve())
            waiting = []
          }
        }
        return { rows: [snapshot] }
      }
      if (sql.startsWith('select user_id,')) return { rows: [{ ...row }] }
      if (sql.startsWith('update public.payments')) {
        if (row.status !== 'pending' || row.user_id === null) return { rows: [], rowCount: 0 }
        row.status = 'paid'
        row.provider_txn_id = String(params[1])
        return { rows: [PENDING_PAYMENT], rowCount: 1 }
      }
      if (sql.includes('insert into public.payment_refunds')) {
        const [paymentId, txnId, amount, reason] = params as [string, string, number, string]
        if (refunds.has(txnId) || otherOrderTxns.includes(txnId)) return { rows: [], rowCount: 0 }
        refunds.set(txnId, { paymentId, amount, reason })
        return { rows: [{ id: `refund-${txnId}` }], rowCount: 1 }
      }
      if (sql.startsWith('select exists'))
        return { rows: [{ recorded: refunds.has(String(params[0])) }], rowCount: 1 }
      throw new Error(`SQL ngoài kịch bản: ${sql}`)
    })
    return { row, refunds }
  }

  const pay = (id: number | string, transferAmount = 40_000) =>
    handler(makeRequest({ id, transferType: 'in', transferAmount, content: 'ENVI7K2M9QRT' }))

  it('mã KHÁC với giao dịch đã trả → đúng MỘT dòng duplicate_payment (kể cả gửi lại), log cảnh báo, không cấp thêm gói', async () => {
    const db = fakeDb()
    expect((await pay(100)).status).toBe(200)
    expect((await pay(200)).status).toBe(200)
    expect((await pay(200)).status).toBe(200) // SePay gửi lại khoản thứ hai
    expect((await pay(100)).status).toBe(200) // SePay gửi lại khoản đầu
    expect([...db.refunds]).toEqual([
      ['200', { paymentId: ORDER_ID, amount: 40_000, reason: 'duplicate_payment' }],
    ])
    expect(db.row.provider_txn_id).toBe('100') // chứng từ của khoản đầu giữ nguyên
    expect(granted.calls).toHaveLength(1)
    const dup = vi
      .mocked(logSecurityEvent)
      .mock.calls.filter(([type]) => type === 'SEPAY_PAYMENT_DUPLICATE')
    expect(dup.map(([, , details]) => details)).toEqual([
      {
        paymentId: ORDER_ID,
        txnId: '200',
        transferAmount: 40_000,
        refundQueued: true,
        duplicate: false,
        stage: 'select',
      },
      expect.objectContaining({ txnId: '200', duplicate: true }),
    ])
  })

  it('ba khoản khác mã → mỗi khoản thừa một dòng, đúng số tiền thực về (kể cả khác giá đơn)', async () => {
    const db = fakeDb({ status: 'paid', provider_txn_id: '100' })
    await pay(200, 40_000)
    await pay('300', 15_000)
    expect([...db.refunds.values()].map((r) => [r.reason, r.amount])).toEqual([
      ['duplicate_payment', 40_000],
      ['duplicate_payment', 15_000],
    ])
    expect(granted.calls).toEqual([])
  })

  it('SePay gửi id dạng số hay chuỗi đều là cùng một mã → không ghi nhầm khoản trùng', async () => {
    const db = fakeDb()
    await pay(100)
    await pay('100')
    expect(db.refunds.size).toBe(0)
  })

  it('đơn đã trả rồi chủ XOÁ tài khoản: gửi lại cùng mã không ghi; mã khác vẫn là duplicate_payment', async () => {
    const db = fakeDb({ status: 'paid', user_id: null, provider_txn_id: '100' })
    await pay(100)
    expect(db.refunds.size).toBe(0)
    await pay(200)
    expect([...db.refunds.values()].map((r) => r.reason)).toEqual(['duplicate_payment'])
    expect(granted.calls).toEqual([])
  })

  it.each([
    { label: 'mã trống', provider_txn_id: null },
    { label: 'mã MANUAL_ do khớp tay ghi', provider_txn_id: `MANUAL_${ORDER_ID}` },
  ])(
    'đơn admin duyệt tay ($label) → ghi một dòng CẦN ĐỐI CHIẾU, không gọi là khoản trùng, không cấp gói',
    async ({ provider_txn_id }) => {
      const db = fakeDb({ status: 'paid', provider_txn_id })
      expect((await pay(200)).status).toBe(200)
      expect((await pay(200)).status).toBe(200)
      expect([...db.refunds]).toEqual([
        ['200', { paymentId: ORDER_ID, amount: 40_000, reason: 'manual_match_review' }],
      ])
      expect(db.row.provider_txn_id).toBe(provider_txn_id)
      expect(granted.calls).toEqual([])
      const types = vi.mocked(logSecurityEvent).mock.calls.map(([type]) => type)
      expect(types).toEqual([
        'SEPAY_PAYMENT_AFTER_MANUAL_MATCH',
        'SEPAY_PAYMENT_AFTER_MANUAL_MATCH',
      ])
    },
  )

  it.each([
    { stage: 'select', stored: '100', reason: 'duplicate_payment' },
    { stage: 'select', stored: `MANUAL_${ORDER_ID}`, reason: 'manual_match_review' },
    { stage: 'update', stored: '100', reason: 'duplicate_payment' },
  ])(
    'mã giao dịch là chứng từ của ĐƠN KHÁC ($reason, $stage) → 200, chỉ ghi log riêng, không vào hàng chờ',
    async ({ stage, stored, reason }) => {
      const db = fakeDb({ status: 'paid', provider_txn_id: stored }, 0, ['200'])
      // Nhánh thua đua: SELECT đầu còn thấy pending, tới UPDATE thì đơn đã trả bằng mã khác.
      if (stage === 'update') query.mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      expect((await pay(200)).status).toBe(200)
      expect(db.refunds.size).toBe(0)
      expect(granted.calls).toEqual([])
      expect(vi.mocked(logSecurityEvent).mock.calls).toEqual([
        [
          'SEPAY_PAYMENT_TXN_OF_OTHER_ORDER',
          'sepay',
          {
            paymentId: ORDER_ID,
            txnId: '200',
            transferAmount: 40_000,
            reason,
            refundQueued: false,
            stage,
          },
        ],
      ])
    },
  )

  it('lỗi CSDL khi ghi khoản trùng → ném (500) để SePay gửi lại; lần sau ghi được', async () => {
    const paidRow = { ...PENDING_PAYMENT, status: 'paid', provider_txn_id: '100' }
    query.mockResolvedValueOnce({ rows: [paidRow] }).mockRejectedValueOnce(new Error('db down'))
    await expect(pay(200)).rejects.toThrow('db down')
    const db = fakeDb({ status: 'paid', provider_txn_id: '100' })
    expect((await pay(200)).status).toBe(200)
    expect(db.refunds.size).toBe(1)
  })

  it('ĐUA hai webhook KHÁC mã cùng thấy pending → một cái cấp gói, cái kia vào hàng chờ trong transaction', async () => {
    const db = fakeDb({}, 2)
    const res = await Promise.all([pay(100), pay(200)])
    expect(res.map((r) => r.status)).toEqual([200, 200])
    expect(granted.calls).toHaveLength(1)
    const loser = db.row.provider_txn_id === '100' ? '200' : '100'
    expect([...db.refunds]).toEqual([
      [loser, { paymentId: ORDER_ID, amount: 40_000, reason: 'duplicate_payment' }],
    ])
    const clientSqls = client.query.mock.calls.map(([sql]) => String(sql))
    expect(clientSqls.some((sql) => sql.includes('insert into public.payment_refunds'))).toBe(true)
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith(
      'SEPAY_PAYMENT_DUPLICATE',
      'sepay',
      expect.objectContaining({ txnId: loser, stage: 'update', duplicate: false }),
    )
  })

  it('ĐUA hai webhook CÙNG mã cùng thấy pending → cấp một lần, KHÔNG vào hàng chờ', async () => {
    const db = fakeDb({}, 2)
    const res = await Promise.all([pay(100), pay(100)])
    expect(res.map((r) => r.status)).toEqual([200, 200])
    expect(granted.calls).toHaveLength(1)
    expect(db.refunds.size).toBe(0)
  })

  it('ĐUA: lỗi CSDL khi bên thua ghi hàng chờ → rollback và ném, không trả success giả', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({
        rows: [{ user_id: 'user-1', status: 'paid', provider_txn_id: '100' }],
      })
      .mockRejectedValueOnce(new Error('db down'))
    await expect(pay(200)).rejects.toThrow('db down')
    expect(client.query.mock.calls.map(([sql]) => sql)).toContain('rollback')
    expect(granted.calls).toEqual([])
  })

  // ── 0777: chuyển thiếu / chuyển muộn ───────────────────────────────────────────────────────
  const PAST_GRACE = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
  const loggedEvents = () =>
    vi.mocked(logSecurityEvent).mock.calls.map(([type, , details]) => [type, details])

  it.each([
    {
      label: 'thiếu',
      amount: 10_000,
      expires_at: undefined,
      reason: 'underpaid_review',
      event: 'SEPAY_PAYMENT_INSUFFICIENT',
    },
    {
      label: 'muộn',
      amount: 40_000,
      expires_at: PAST_GRACE,
      reason: 'late_review',
      event: 'SEPAY_PAYMENT_LATE',
    },
    {
      label: 'vừa muộn vừa thiếu',
      amount: 10_000,
      expires_at: PAST_GRACE,
      reason: 'late_review',
      event: 'SEPAY_PAYMENT_LATE',
    },
  ])(
    'chuyển $label → đúng MỘT dòng $reason (kể cả gửi lặp), đơn giữ pending, không cấp gói, giữ tên log $event',
    async ({ amount, expires_at, reason, event }) => {
      const db = fakeDb(expires_at ? { expires_at } : {})
      expect((await pay(100, amount)).status).toBe(200)
      const again = await pay(100, amount)
      expect(again.status).toBe(200)
      expect(await again.json()).toEqual({ success: true })
      expect([...db.refunds]).toEqual([['100', { paymentId: ORDER_ID, amount, reason }]])
      expect(db.row).toMatchObject({ status: 'pending', provider_txn_id: null })
      expect(granted.calls).toEqual([])
      const common = {
        paymentId: ORDER_ID,
        txnId: '100',
        expected: 40_000,
        got: amount,
        refundQueued: true,
        stage: 'lock',
      }
      expect(loggedEvents()).toEqual([
        [event, expect.objectContaining({ ...common, duplicate: false })],
        [event, expect.objectContaining({ ...common, duplicate: true })],
      ])
      // Ghi qua CLIENT của transaction, sau khi khoá dòng đơn. Khoá phải là `no key update`: khoá
      // `for update` chặn kiểm khoá ngoại của lần ghi sổ song song ⇒ khoá chéo.
      const sqls = client.query.mock.calls.map(([sql]) => String(sql))
      expect(sqls[0]).toBe('begin')
      expect(sqls[1]).toMatch(/from public\.payments where id = \$1 for no key update$/)
      expect(sqls[2]).toContain('insert into public.payment_refunds')
      expect(sqls[3]).toBe('commit')
    },
  )

  it('thiếu rồi chuyển ĐỦ → vẫn cấp gói như cũ, dòng thiếu còn nguyên; hai khoản thiếu KHÔNG cộng dồn', async () => {
    const db = fakeDb()
    await pay(100, 20_000)
    await pay(101, 20_000) // cộng lại đủ 40.000 nhưng vẫn không cấp gói
    expect(granted.calls).toEqual([])
    expect(db.row.status).toBe('pending')
    await pay(102, 40_000)
    expect(granted.calls).toHaveLength(1)
    expect(db.row).toMatchObject({ status: 'paid', provider_txn_id: '102' })
    expect([...db.refunds].map(([txn, r]) => [txn, r.reason, r.amount])).toEqual([
      ['100', 'underpaid_review', 20_000],
      ['101', 'underpaid_review', 20_000],
    ])
    await pay(100, 20_000) // SePay gửi lại khoản thiếu sau khi đơn đã trả: không thêm dòng
    expect(db.refunds.size).toBe(2)
    expect(db.refunds.get('100')?.reason).toBe('underpaid_review')
  })

  it.each([
    { label: 'người dùng vừa huỷ', now: { status: 'cancelled' }, reason: 'cancelled_by_user' },
    {
      label: 'chủ vừa xoá tài khoản',
      now: { status: 'expired', user_id: null },
      reason: 'account_deleted',
    },
    {
      label: 'vừa được trả bằng giao dịch khác',
      now: { status: 'paid', provider_txn_id: '900' },
      reason: 'duplicate_payment',
    },
    {
      label: 'admin vừa khớp tay',
      now: { status: 'paid', provider_txn_id: `MANUAL_${ORDER_ID}` },
      reason: 'manual_match_review',
    },
  ])(
    'ĐUA: khoản thiếu/muộn mà giữa SELECT và lúc ghi $label → lý do theo trạng thái dưới khoá',
    async ({ now, reason }) => {
      for (const { txn, amount, expires_at } of [
        { txn: 100, amount: 10_000, expires_at: undefined },
        { txn: 101, amount: 40_000, expires_at: PAST_GRACE },
      ]) {
        const db = fakeDb(now)
        query.mockResolvedValueOnce({ rows: [{ ...PENDING_PAYMENT, expires_at }] })
        expect((await pay(txn, amount)).status).toBe(200)
        expect([...db.refunds.values()]).toEqual([{ paymentId: ORDER_ID, amount, reason }])
      }
      expect(granted.calls).toEqual([])
      expect(loggedEvents().map(([type]) => type)).not.toContain('SEPAY_PAYMENT_INSUFFICIENT')
    },
  )

  it('ĐUA ở đúng mốc hết ân hạn: chính giao dịch này vừa trả đơn xong → không ghi sổ', async () => {
    const db = fakeDb({ status: 'paid', provider_txn_id: '100' })
    query.mockResolvedValueOnce({ rows: [{ ...PENDING_PAYMENT, expires_at: PAST_GRACE }] })
    expect((await pay(100)).status).toBe(200)
    expect(db.refunds.size).toBe(0)
    expect(logSecurityEvent).not.toHaveBeenCalled()
  })

  it('khoản thiếu mang mã giao dịch của ĐƠN KHÁC → 200, chỉ ghi log riêng, không vào sổ', async () => {
    const db = fakeDb({}, 0, ['200'])
    expect((await pay(200, 10_000)).status).toBe(200)
    expect(db.refunds.size).toBe(0)
    expect(loggedEvents()).toEqual([
      [
        'SEPAY_PAYMENT_TXN_OF_OTHER_ORDER',
        expect.objectContaining({ reason: 'underpaid_review', refundQueued: false }),
      ],
    ])
  })

  it('lỗi CSDL khi ghi khoản thiếu → rollback, ném (500) để SePay gửi lại, vẫn còn dòng log', async () => {
    query
      .mockResolvedValueOnce({ rows: [PENDING_PAYMENT] })
      .mockResolvedValueOnce({ rows: [{ ...PENDING_PAYMENT, provider_txn_id: null }] })
      .mockRejectedValueOnce(new Error('db down'))
    await expect(pay(100, 10_000)).rejects.toThrow('db down')
    expect(client.query.mock.calls.map(([sql]) => sql)).toContain('rollback')
    expect(loggedEvents()).toEqual([
      [
        'SEPAY_PAYMENT_INSUFFICIENT',
        expect.objectContaining({ txnId: '100', refundQueued: false }),
      ],
    ])
  })
})

// Audit 2026-10-20, D-5: ca biên của thân request — SePay gửi lại tới 7 lần nếu không nhận 200,
// nên body hỏng/không phải object PHẢI trả 200 (không phải ca ta xử lý được) mà không đụng DB.
describe('/api/payment-webhook — thân request hỏng (D-5)', () => {
  function rawRequest(body: string): Request {
    return new Request('http://localhost/api/payment-webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Apikey ${API_KEY}` },
      body,
    })
  }

  it('body không phải JSON → 200 success (không để SePay lặp), KHÔNG query, KHÔNG log payload', async () => {
    const resp = await handler(rawRequest('{không phải json'))
    expect(resp.status).toBe(200)
    expect(await resp.json()).toEqual({ success: true })
    expect(query).not.toHaveBeenCalled()
    expect(vi.mocked(logSecurityEvent)).not.toHaveBeenCalled()
  })

  it('payload là MẢNG → 200, log BAD_PAYLOAD với payloadType "array", txnId null, keys rỗng', async () => {
    const resp = await handler(makeRequest([{ id: 1 }]))
    expect(resp.status).toBe(200)
    expect(query).not.toHaveBeenCalled()
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith('SEPAY_WEBHOOK_BAD_PAYLOAD', 'sepay', {
      payloadType: 'array',
      keys: [],
      txnId: null,
    })
  })

  it('payload là chuỗi/null → payloadType đúng kiểu, không ném', async () => {
    expect((await handler(makeRequest('abc'))).status).toBe(200)
    expect((await handler(makeRequest(null))).status).toBe(200)
    const types = vi
      .mocked(logSecurityEvent)
      .mock.calls.map((c) => (c[2] as { payloadType: string }).payloadType)
    expect(types).toEqual(['string', 'object'])
    expect(query).not.toHaveBeenCalled()
  })

  it('id không phải number/string (boolean) → txnId null trong log, vẫn 200', async () => {
    const resp = await handler(
      makeRequest({ id: true, transferType: 'in', transferAmount: 1, content: 'x' }),
    )
    expect(resp.status).toBe(200)
    expect(vi.mocked(logSecurityEvent)).toHaveBeenCalledWith(
      'SEPAY_WEBHOOK_BAD_PAYLOAD',
      'sepay',
      expect.objectContaining({ payloadType: 'object', txnId: null }),
    )
  })

  it('id là chuỗi rất dài → txnId bị cắt còn 64 ký tự trong log', async () => {
    const resp = await handler(
      makeRequest({ id: 'x'.repeat(200), transferType: 'in', transferAmount: 'sai' }),
    )
    expect(resp.status).toBe(200)
    const logged = vi.mocked(logSecurityEvent).mock.calls[0]![2] as { txnId: string }
    expect(logged.txnId).toHaveLength(64)
  })
})
