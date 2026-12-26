// Test mời bạn — tập trung vào CHỐNG GIAN LẬN, vì thưởng ở đây là tiền API thật:
//  1. Không tự mời chính mình.
//  2. Mã không tồn tại → từ chối.
//  3. 1 người chỉ được ghi nhận lời mời 1 lần (không đổi được người mời).
//  4. CHƯA xác thực email → KHÔNG thưởng (hàng rào chính chống email giả).
//  5. Đã thưởng rồi → không thưởng lần 2 (chống race + gọi lặp).
//  6. Thiết bị đã được thưởng lượt khác → không thưởng, nhưng KHÔNG khoá tài khoản.
//  7. Vượt trần 10 lượt → người MỜI hết được thưởng, người ĐƯỢC MỜI vẫn được.
//  8. Sổ chống lạm dụng (0545): người được mời trùng tài khoản đã xoá từng được thưởng → không
//     thưởng; lượt thưởng của tài khoản cũ cùng email tính vào trần người mời; người mời đã xoá
//     (referrer_id null) → chỉ người được mời nhận.

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Pool, Client, type PoolClient } from 'pg'

vi.mock('@dhcb/core-db/pgPool', () => ({ getPgPool: vi.fn() }))
const security = vi.hoisted(() => ({ logSecurityEvent: vi.fn() }))
vi.mock('@dhcb/core-auth/security', () => security)
const ledger = vi.hoisted(() => ({
  isBenefitBlocked: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
  erasedBenefitUnits: vi.fn<(...args: unknown[]) => Promise<number>>(),
}))
vi.mock('@dhcb/core-billing/erasedBenefitLedger', () => ledger)
import {
  claimReferral,
  rewardReferralIfEligible,
  ensureReferralCode,
  getReferralStats,
} from './referral'
import { getPgPool } from '@dhcb/core-db/pgPool'

const mockedGetPool = vi.mocked(getPgPool)
const query = vi.fn()

beforeEach(() => {
  query.mockReset()
  query.mockResolvedValue({ rows: [], rowCount: 0 })
  mockedGetPool.mockReturnValue({ query } as unknown as ReturnType<typeof getPgPool>)
  security.logSecurityEvent.mockReset()
  ledger.isBenefitBlocked.mockReset().mockResolvedValue(false)
})

describe('claimReferral', () => {
  it('mã không tồn tại → từ chối', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    expect(await claimReferral('u2', 'ABC123')).toEqual({ ok: false, reason: 'code_not_found' })
  })

  it('tự mời chính mình → từ chối', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: 'u1' }] })
    expect(await claimReferral('u1', 'ABC123')).toEqual({ ok: false, reason: 'self_invite' })
  })

  it('đã có người mời trước đó → KHÔNG ghi đè (không đổi được người mời)', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: 'u1' }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
    expect(await claimReferral('u2', 'ABC123')).toEqual({ ok: false, reason: 'already_referred' })
  })

  it('hợp lệ → ghi nhận lời mời, chuẩn hoá mã về chữ HOA', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: 'u1' }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    expect(await claimReferral('u2', ' abc123 ')).toEqual({ ok: true })
    expect(query.mock.calls[0]?.[1]).toEqual(['ABC123'])
  })

  it('lưu kèm dấu vân tay thiết bị khi có', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: 'u1' }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    await claimReferral('u2', 'ABC123', 'a'.repeat(64))
    expect((query.mock.calls[1]?.[1] as unknown[])[2]).toBe('a'.repeat(64))
  })
})

// Fake DB giữ khoá tới commit/rollback, cô lập thay đổi để kiểm nguyên tử và race thật sự.
describe('rewardReferralIfEligible — bằng chứng, nguyên tử và đồng thời', () => {
  type Referral = {
    referrer_id: string | null
    device_hash: string | null
    rewarded_at: Date | null
    reward_blocked_at?: Date | null
  }
  const referrals = new Map<string, Referral>()
  let rewardWrites = 0
  const locks = new Map<string, Promise<void>>()
  let verified: boolean
  let graded: boolean
  let cefrPassed: boolean
  let failCommit: boolean
  let clients: PoolClient[]

  beforeEach(() => {
    referrals.clear()
    rewardWrites = 0
    locks.clear()
    verified = true
    graded = true
    cefrPassed = false
    failCommit = false
    clients = []
    referrals.set('u2', { referrer_id: 'u1', device_hash: null, rewarded_at: null })
    const connect = vi.fn(async () => {
      const releases: (() => void)[] = []
      const held = new Set<string>()
      const acquire = async (key: string) => {
        if (held.has(key)) return
        const previous = locks.get(key) ?? Promise.resolve()
        locks.set(
          key,
          new Promise<void>((resolve) => {
            releases.push(resolve)
          }),
        )
        await previous
        held.add(key)
      }
      const finish = () => releases.splice(0).forEach((release) => release())
      const state = {
        reward: null as string | null,
        blocked: null as string | null,
      }
      const transactionQuery = vi.fn(async (sql: string, params: unknown[] = []) => {
        if (sql === 'begin') return { rows: [] }
        if (sql === 'rollback') {
          finish()
          return { rows: [] }
        }
        if (sql === 'commit') {
          if (failCommit) {
            failCommit = false
            throw new Error('commit failed')
          }
          if (state.reward) {
            referrals.get(state.reward)!.rewarded_at = new Date()
            rewardWrites++
          }
          if (state.blocked) referrals.get(state.blocked)!.reward_blocked_at = new Date()
          finish()
          return { rows: [] }
        }
        if (sql.includes('select email_verified'))
          return { rows: [{ email_verified: verified ? new Date() : null }] }
        if (sql.includes('platform.completion_evidence')) {
          expect(sql).toContain("evidence_kind = 'server_graded'")
          expect(sql).toContain("activity_kind = 'stem_lesson_check'")
          expect(sql).toContain('passed = true and total > 0')
          return { rows: [{ eligible: graded }] }
        }
        if (sql.includes('platform.feature_state'))
          return {
            rows: [
              {
                cefr_exams: cefrPassed
                  ? { A1: { passed: true, bestPct: 80, attempts: 1, lastAt: '2026-09-27' } }
                  : {},
              },
            ],
          }
        if (sql.includes('for update')) {
          await acquire(`row:${String(params[0])}`)
          const referral = referrals.get(String(params[0]))
          return { rows: referral ? [{ ...referral }] : [] }
        }
        if (sql.includes('pg_advisory_xact_lock')) {
          await acquire(String(params[0]))
          return { rows: [] }
        }
        if (sql.includes('device_hash = $1')) {
          expect(held.has(`referral:device:${String(params[0])}`)).toBe(true)
          return {
            rows: [
              {
                count: String(
                  [...referrals].filter(
                    ([id, row]) =>
                      id !== params[1] && row.device_hash === params[0] && row.rewarded_at,
                  ).length,
                ),
              },
            ],
          }
        }
        if (sql.startsWith('update public.referrals set reward_blocked_at')) {
          state.blocked = String(params[0])
          return { rows: [], rowCount: 1 }
        }
        if (sql.startsWith('update public.referrals')) {
          state.reward = String(params[0])
          return { rows: [], rowCount: 1 }
        }
        throw new Error(`Unexpected SQL: ${sql}`)
      })
      const client = Object.assign(new Client(), {
        query: transactionQuery,
        release: vi.fn(finish),
      })
      clients.push(client)
      return client
    })
    mockedGetPool.mockReturnValue(Object.assign(new Pool(), { query, connect }))
  })

  it('chưa xác minh email không tính lượt mời dù bài đã được server chấm', async () => {
    verified = false
    await rewardReferralIfEligible('u2')
    expect(referrals.get('u2')?.rewarded_at).toBeNull()
  })

  it('chưa có bằng chứng đạt bài thì chưa tính', async () => {
    graded = false
    await rewardReferralIfEligible('u2')
    expect(referrals.get('u2')?.rewarded_at).toBeNull()
  })

  it('đạt bài thi CEFR do server chấm cũng tính lượt mời', async () => {
    graded = false
    cefrPassed = true
    await rewardReferralIfEligible('u2')
    expect(referrals.get('u2')?.rewarded_at).toBeInstanceOf(Date)
  })

  it('không có lời mời thì không ghi gì', async () => {
    referrals.clear()
    await rewardReferralIfEligible('u2')
    expect(rewardWrites).toBe(0)
  })

  it('hai lần hoàn thành đồng thời và retry chỉ đánh dấu một lần', async () => {
    await Promise.all([rewardReferralIfEligible('u2'), rewardReferralIfEligible('u2')])
    await rewardReferralIfEligible('u2')
    expect(rewardWrites).toBe(1)
    expect(clients.every((client) => vi.mocked(client.release).mock.calls.length === 1)).toBe(true)
  })

  it('lỗi commit không để lại rewarded_at; retry khôi phục', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      failCommit = true
      await rewardReferralIfEligible('u2')
      expect(referrals.get('u2')?.rewarded_at).toBeNull()
      await rewardReferralIfEligible('u2')
      expect(referrals.get('u2')?.rewarded_at).toBeInstanceOf(Date)
    } finally {
      spy.mockRestore()
    }
  })

  it('cùng thiết bị, khác người mời, chạy đồng thời vẫn chỉ một lượt được tính', async () => {
    referrals.get('u2')!.device_hash = 'shared-device'
    referrals.set('u4', { referrer_id: 'u3', device_hash: 'shared-device', rewarded_at: null })
    await Promise.all([rewardReferralIfEligible('u2'), rewardReferralIfEligible('u4')])
    expect([...referrals.values()].filter((row) => row.rewarded_at)).toHaveLength(1)
  })

  it('0545: người được mời trùng tài khoản đã xoá ⇒ đánh dấu bị chặn, log không PII', async () => {
    referrals.get('u2')!.device_hash = 'dev-u2'
    ledger.isBenefitBlocked.mockResolvedValue(true)
    await rewardReferralIfEligible('u2')
    expect(referrals.get('u2')?.rewarded_at).toBeNull()
    // Đánh dấu bị chặn ⇒ không còn "chờ"; lần chấm bài sau không tra sổ lại.
    expect(referrals.get('u2')?.reward_blocked_at).toBeInstanceOf(Date)
    await rewardReferralIfEligible('u2')
    expect(ledger.isBenefitBlocked).toHaveBeenCalledOnce()
    const [db, userId, benefit, devices] = ledger.isBenefitBlocked.mock.calls[0] ?? []
    expect(clients).toContain(db) // tra trong CHÍNH transaction
    expect([userId, benefit, devices]).toEqual(['u2', 'referral_referee', ['dev-u2']])
    expect(security.logSecurityEvent).toHaveBeenCalledWith(
      'REFERRAL_REPEAT_AFTER_ERASURE',
      'system',
      { benefit: 'referral_referee' },
    )
  })

  it('0545: người mời đã xoá tài khoản (referrer_id null) ⇒ lượt mời vẫn được đánh dấu', async () => {
    referrals.get('u2')!.referrer_id = null
    await rewardReferralIfEligible('u2')
    expect(referrals.get('u2')?.rewarded_at).toBeInstanceOf(Date)
  })
})

describe('claimReferral — hàng rào DB (check_violation)', () => {
  it('DB ném lỗi check_violation (23514) → coi như tự mời chính mình', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: 'u1' }] })
      .mockRejectedValueOnce(Object.assign(new Error('check violation'), { code: '23514' }))
    expect(await claimReferral('u2', 'ABC123')).toEqual({ ok: false, reason: 'self_invite' })
  })

  it('DB ném lỗi khác (không phải 23514) → ném ra ngoài', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: 'u1' }] }).mockRejectedValueOnce(new Error('lỗi lạ'))
    await expect(claimReferral('u2', 'ABC123')).rejects.toThrow('lỗi lạ')
  })
})

describe('ensureReferralCode', () => {
  it('user đã có mã → trả về luôn, không sinh mới', async () => {
    query.mockResolvedValueOnce({ rows: [{ referral_code: 'ABCDEF' }] })
    expect(await ensureReferralCode('u1')).toBe('ABCDEF')
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('chưa có mã → sinh mới và ghi thành công', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ referral_code: null }] })
      .mockResolvedValueOnce({ rows: [{ referral_code: 'XYZ123' }] })
    const code = await ensureReferralCode('u1')
    expect(code).toBe('XYZ123')
  })

  it('mã đầu trùng (unique_violation) → thử mã khác rồi thành công', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ referral_code: null }] })
      .mockRejectedValueOnce(Object.assign(new Error('trùng'), { code: '23505' }))
      .mockResolvedValueOnce({ rows: [{ referral_code: 'RETRY1' }] })
    const code = await ensureReferralCode('u1')
    expect(code).toBe('RETRY1')
  })

  it('insert không trả dòng (request song song vừa ghi) → đọc lại thấy mã đã có', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ referral_code: null }] })
      .mockResolvedValueOnce({ rows: [] }) // insert không update được dòng nào
      .mockResolvedValueOnce({ rows: [{ referral_code: 'RACE01' }] }) // đọc lại
    const code = await ensureReferralCode('u1')
    expect(code).toBe('RACE01')
  })

  it('lỗi khác unique_violation khi insert → ném ra ngoài', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ referral_code: null }] })
      .mockRejectedValueOnce(new Error('lỗi lạ'))
    await expect(ensureReferralCode('u1')).rejects.toThrow('lỗi lạ')
  })

  it('trùng mã liên tục vượt quá số lần thử tối đa → ném lỗi', async () => {
    query.mockResolvedValueOnce({ rows: [{ referral_code: null }] })
    // Mọi lần insert đều đụng unique_violation.
    query.mockRejectedValue(Object.assign(new Error('trùng'), { code: '23505' }))
    await expect(ensureReferralCode('u1')).rejects.toThrow(
      'Không sinh được mã mời sau nhiều lần thử',
    )
  })
})

describe('getReferralStats', () => {
  it('trả về đủ thống kê: mã, số mời thành công, số đang chờ', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ referral_code: 'ABCDEF' }] }) // ensureReferralCode
      .mockResolvedValueOnce({ rows: [{ rewarded: '3', pending: '2' }] })
    const stats = await getReferralStats('u1')
    const statsSql = query.mock.calls[1]?.[0] as string
    expect(statsSql).toContain('rewarded_at is null and reward_blocked_at is null')
    expect(stats).toEqual({
      code: 'ABCDEF',
      rewardedCount: 3,
      pendingCount: 2,
    })
  })
})
