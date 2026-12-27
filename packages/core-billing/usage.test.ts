import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { getPgPool } from '@dhcb/core-db/pgPool'
import {
  beginCompanionUsage,
  finishCompanionUsage,
  checkAiCircuitBreaker,
  checkAndConsumeUsage,
  refundUsage,
  isUsageMode,
} from './usage.js'
import { invalidateSettingsCache } from '@dhcb/core-db/settings'

// Mock Pool Postgres để test logic đếm/hoàn lượt OFFLINE (không cần DB thật).
vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: vi.fn() }))
const mockedGetPool = vi.mocked(getPgPool)

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  // getAppSettings() cache trong bộ nhớ tiến trình (TTL 30s) — reset giữa các test để mock
  // pool mới không bị "ăn" giá trị cache từ test trước.
  invalidateSettingsCache()
})
afterEach(() => {
  vi.restoreAllMocks()
})

// Dòng app_settings giả — promo_until: null (tắt khuyến mãi) trừ khi test cố tình bật, để
// không làm nhiễu các assertion về hạn mức riêng từng gói.
//
// GĐ1 2026-09-12: cột DB `pro_daily_limit` giữ nguyên TÊN nhưng Ý NGHĨA nay là hạn mức của gói
// FREE (mặc định production = 30 = hạn mức Plus cũ). Ở đây đặt 30 cho khớp mặc định thật.
const FAKE_SETTINGS_ROW = {
  pro_daily_limit: 30,
  vip_daily_limit: 1_000_000,
  promo_until: null as string | null,
  ai_circuit_breaker: false,
  updated_at: '2026-01-01T00:00:00.000Z',
}

// query giả: phân biệt câu lệnh theo chuỗi SQL (chứa 'profiles' / 'app_settings' /
// 'consume_usage' / 'refund_usage').
function mockPool(opts: {
  plan?: 'free' | 'vip' | 'pro'
  planExpiresAt?: string | null
  verified?: boolean
  noUser?: boolean
  userError?: Error
  consumeResult?: unknown
  queryError?: Error
  meterError?: Error
  promoUntil?: string | null
  aiCircuitBreaker?: boolean
  // Phanh tay theo môn (bảng subject_limits, migration 0029). undefined = KHÔNG có dòng nào
  // trong bảng → mặc định enforce (hành vi hiện tại của production cho môn chưa khai báo).
  subjectEnforced?: boolean
}) {
  const query = vi.fn(async (sql: string) => {
    if (opts.queryError) throw opts.queryError
    if (sql.includes('from public.profiles'))
      return {
        rows: [{ plan: opts.plan ?? 'free', plan_expires_at: opts.planExpiresAt ?? null }],
      }
    if (sql.includes('from public.users')) {
      if (opts.userError) throw opts.userError
      return { rows: opts.noUser ? [] : [{ verified: opts.verified ?? true }] }
    }
    if (sql.includes('from public.app_settings'))
      return {
        rows: [
          {
            ...FAKE_SETTINGS_ROW,
            promo_until: opts.promoUntil ?? null,
            ai_circuit_breaker: opts.aiCircuitBreaker ?? false,
          },
        ],
      }
    if (sql.includes('from public.subject_limits'))
      return {
        rows: opts.subjectEnforced === undefined ? [] : [{ enforced: opts.subjectEnforced }],
      }
    // Free VÀ VIP: cùng một hạn mức TỔNG/ngày, chỉ khác con số (GĐ1 2026-09-12) — vẫn tăng đúng
    // cột theo mode, nhưng ngưỡng chặn là SUM mọi cột (consume_usage_total, migration 0016).
    if (sql.includes('insert into public.companion_pending_usage')) {
      if (opts.meterError) throw opts.meterError
      return { rowCount: opts.consumeResult === false ? 0 : 1 }
    }
    if (sql.includes('consume_usage_total')) {
      if (opts.meterError) throw opts.meterError
      return {
        rows: [
          { consume_usage_total: Object.hasOwn(opts, 'consumeResult') ? opts.consumeResult : true },
        ],
      }
    }
    if (sql.includes('refund_usage')) return { rows: [] }
    return { rows: [] }
  })
  return { query } as unknown as ReturnType<typeof getPgPool>
}

function consumeCallOf(pool: ReturnType<typeof getPgPool>) {
  return vi.mocked(pool.query).mock.calls.find(([sql]) => (sql as string).includes('consume_usage'))
}

describe('checkAndConsumeUsage — tài khoản đã xác minh: trần 365 lượt/ngày', () => {
  beforeEach(() => mockedGetPool.mockReset())

  it.each(['chat', 'writing', 'speaking', 'stt', 'pronounce', 'code_feedback'] as const)(
    'mode %s: trừ đúng cột với trần 365',
    async (mode) => {
      const pool = mockPool({ consumeResult: true })
      mockedGetPool.mockReturnValue(pool)
      const r = await checkAndConsumeUsage('u1', mode)
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(consumeCallOf(pool)?.[1]).toEqual([
        'u1',
        expect.any(String),
        `${mode}_count`,
        365,
        'english',
      ])
    },
  )

  it('hết 365 lượt → chặn, KHÔNG mời xác minh email', async () => {
    mockedGetPool.mockReturnValue(mockPool({ consumeResult: false }))
    const r = await checkAndConsumeUsage('u1', 'chat')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.message).toMatch(/đã dùng hết lượt.*365/)
      expect(r.message).not.toMatch(/xác minh email/i)
    }
  })

  it('cầu dao AI bật → vẫn chặn, không ghi lượt', async () => {
    const pool = mockPool({ aiCircuitBreaker: true })
    mockedGetPool.mockReturnValue(pool)
    const r = await checkAndConsumeUsage('u1', 'chat')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toMatch(/bảo trì/i)
    expect(pool.query).toHaveBeenCalledTimes(1)
  })

  it.each([undefined, null, false, 1, 'true'])(
    'ghi lượt không xác minh được (%s) → không gọi provider',
    async (consumeResult) => {
      mockedGetPool.mockReturnValue(mockPool({ consumeResult }))
      expect((await checkAndConsumeUsage('u1', 'chat')).ok).toBe(false)
    },
  )

  it.each([{ meterError: new Error('pg') }, { queryError: new Error('db down') }])(
    'lỗi CSDL %j → fail closed',
    async (opts) => {
      mockedGetPool.mockReturnValue(mockPool(opts))
      expect((await checkAndConsumeUsage('u1', 'chat')).ok).toBe(false)
    },
  )
})

describe('tài khoản CHƯA xác minh email — giới hạn 30 lượt/ngày', () => {
  beforeEach(() => mockedGetPool.mockReset())

  it.each([{ verified: false }, { noUser: true }])('%j → trừ theo hạn mức ngày', async (opts) => {
    const pool = mockPool({ ...opts, consumeResult: true })
    mockedGetPool.mockReturnValue(pool)
    expect((await checkAndConsumeUsage('u1', 'chat')).ok).toBe(true)
    expect(consumeCallOf(pool)?.[1]).toEqual([
      'u1',
      expect.any(String),
      'chat_count',
      30,
      'english',
    ])
  })

  it('hết lượt → chặn, chỉ cách mở khoá', async () => {
    mockedGetPool.mockReturnValue(mockPool({ verified: false, consumeResult: false }))
    const r = await checkAndConsumeUsage('u1', 'chat')
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.message).toMatch(/đã dùng hết lượt.*30.*Xác minh email.*365/)
      expect(r.message).toMatch(/30.*Verify your email.*365/)
      expect(r.message).not.toMatch(/không giới hạn|unlimited/i)
    }
  })

  it('sang ngày mới ở Việt Nam dùng khoá ngày mới và giữ trần 30', async () => {
    vi.useFakeTimers()
    try {
      for (const [instant, day] of [
        ['2026-12-27T16:59:59Z', '2026-12-27'],
        ['2026-12-27T17:00:00Z', '2026-12-28'],
      ] as const) {
        vi.setSystemTime(new Date(instant))
        const pool = mockPool({ verified: false, consumeResult: true })
        mockedGetPool.mockReturnValue(pool)
        await checkAndConsumeUsage('u1', 'chat')
        expect(consumeCallOf(pool)?.[1]).toEqual(['u1', day, 'chat_count', 30, 'english'])
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('không đọc được trạng thái xác minh → từ chối', async () => {
    mockedGetPool.mockReturnValue(mockPool({ userError: new Error('db') }))
    expect((await checkAndConsumeUsage('u1', 'chat')).ok).toBe(false)
  })

  it('Bạn Đồng Hành cũng theo hạn mức đó', async () => {
    const pool = mockPool({ verified: false, consumeResult: false })
    mockedGetPool.mockReturnValue(pool)
    const r = await beginCompanionUsage('u1')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toMatch(/đã dùng hết lượt/)
    const call = vi
      .mocked(pool.query)
      .mock.calls.find(([q]) => String(q).includes('companion_pending_usage'))
    expect(call?.[0]).toContain('consume_usage_total')
  })
})

describe('refundUsage', () => {
  beforeEach(() => mockedGetPool.mockReset())

  it('hoàn đúng cột của mode qua refund_usage (Free và VIP nay cùng một đường)', async () => {
    for (const plan of ['free', 'vip'] as const) {
      const pool = mockPool({ plan })
      mockedGetPool.mockReturnValue(pool)
      await refundUsage('u1', 'stt')
      const refundCall = vi
        .mocked(pool.query)
        .mock.calls.find(([sql]) => (sql as string).includes('refund_usage'))
      expect(refundCall?.[1]).toEqual(['u1', expect.any(String), 'stt_count', 'english'])
    }
  })

  it('KHÔNG còn gọi refund_rolling_credit của cơ chế kho lượt cũ', async () => {
    const pool = mockPool({ plan: 'free' })
    mockedGetPool.mockReturnValue(pool)
    await refundUsage('u1', 'stt')
    const sqls = vi.mocked(pool.query).mock.calls.map((c) => String(c[0]))
    expect(sqls.some((s) => s.includes('refund_rolling_credit'))).toBe(false)
  })

  // Audit 2026-08-12 — hoàn lượt phải nhắm ĐÚNG NGÀY đã trừ, không phải "hôm nay" tính lại.
  it('refundUsage nhận `day` → hoàn vào đúng ngày đó, không phải hôm nay', async () => {
    const pool = mockPool({ plan: 'free' })
    mockedGetPool.mockReturnValue(pool)
    await refundUsage('u1', 'chat', '2020-01-01')
    const refundCalls = vi
      .mocked(pool.query)
      .mock.calls.filter(([sql]) => String(sql).includes('refund_'))
    expect(refundCalls.length).toBeGreaterThan(0)
    for (const [, params] of refundCalls) expect(params as unknown[]).toContain('2020-01-01')
  })

  it('DB lỗi → nuốt êm (FAIL-OPEN), không ném', async () => {
    mockedGetPool.mockReturnValue(mockPool({ queryError: new Error('db down') }))
    await expect(refundUsage('u1', 'chat')).resolves.toBeUndefined()
  })
})

describe('isUsageMode', () => {
  it('chỉ chấp nhận các mode hợp lệ', () => {
    expect(isUsageMode('chat')).toBe(true)
    expect(isUsageMode('stt')).toBe(true)
    expect(isUsageMode('writing')).toBe(true)
    expect(isUsageMode('speaking')).toBe(true)
    expect(isUsageMode('pronounce')).toBe(true)
    expect(isUsageMode('hack')).toBe(false)
    expect(isUsageMode(null)).toBe(false)
  })
})

// Audit 2026-10-26, AUD-CFG-001: cầu dao dùng chung cho cả khách (core-auth/actorUsage).
describe('checkAiCircuitBreaker', () => {
  it('cầu dao tắt → ok', async () => {
    mockedGetPool.mockReturnValue(mockPool({ aiCircuitBreaker: false }))
    expect(await checkAiCircuitBreaker()).toEqual({ ok: true })
  })
  it('cầu dao bật → chặn với lời nhắn bảo trì', async () => {
    mockedGetPool.mockReturnValue(mockPool({ aiCircuitBreaker: true }))
    const r = await checkAiCircuitBreaker()
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.message).toMatch(/tạm dừng/)
  })
  it('không đọc được cấu hình → FAIL-CLOSED', async () => {
    mockedGetPool.mockReturnValue(mockPool({ queryError: new Error('db down') }))
    expect((await checkAiCircuitBreaker()).ok).toBe(false)
  })
})

describe('Chứng từ Companion', () => {
  it('ghi một chứng từ cho mỗi lượt, theo trần của tài khoản', async () => {
    const pool = mockPool({})
    mockedGetPool.mockReturnValue(pool)
    const a = await beginCompanionUsage('u1')
    const b = await beginCompanionUsage('u1')
    if (!a.ok || !b.ok) throw new Error('Thiếu chứng từ')
    expect(a.turnId).not.toBe(b.turnId)
    const calls = vi
      .mocked(pool.query)
      .mock.calls.filter(([q]) => String(q).includes('companion_pending_usage'))
    expect(calls).toHaveLength(2)
    expect(calls[0]?.[0]).toContain('consume_usage_total')
    expect(calls[0]?.[1]).toEqual([
      a.turnId,
      'u1',
      expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      'english',
      365,
    ])
  })
  it.each([{ aiCircuitBreaker: true }, { meterError: new Error('pg') }])(
    'từ chối khi thiếu chứng từ %j',
    async (opts) => {
      mockedGetPool.mockReturnValue(mockPool(opts))
      expect((await beginCompanionUsage('u1')).ok).toBe(false)
    },
  )
  it('mất phản hồi chỉ phát lại đúng lệnh kết thúc', async () => {
    const pool = mockPool({})
    mockedGetPool.mockReturnValue(pool)
    vi.mocked(pool.query).mockRejectedValueOnce(new Error('disconnected'))
    await finishCompanionUsage('u1', 'turn-a', 'refund')
    expect(pool.query).toHaveBeenCalledTimes(2)
    expect(vi.mocked(pool.query).mock.calls[0]).toEqual(vi.mocked(pool.query).mock.calls[1])
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('finish_companion_usage'), [
      'u1',
      'turn-a',
      true,
    ])
  })
  it('hai lần ghi đều lỗi thì cảnh báo, không hoàn theo ngày', async () => {
    const pool = mockPool({ queryError: new Error('offline') })
    mockedGetPool.mockReturnValue(pool)
    await finishCompanionUsage('u1', 'turn-a', 'complete')
    expect(pool.query).toHaveBeenCalledTimes(2)
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('đối soát'))
  })
})
