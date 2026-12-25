// Test TÍCH HỢP trên Postgres THẬT: xoá tài khoản đúng lúc chính người đó còn yêu cầu đang chạy
// (changelog 0778).
//
// VÌ SAO PHẢI LÀ DB THẬT: deadlock giữa khoá dòng `public.users` của `deleteAccount` và khoá dòng
// dữ liệu của yêu cầu đang chạy chỉ Postgres mới sinh ra (`40P01`).
//
// Job `unit` của CI KHÔNG có Postgres ⇒ tự BỎ QUA khi thiếu `DATABASE_URL`; job `sql-prepare` chạy
// thật. Chạy tay: tạo DB, `npm run migrate:pg`, rồi
// `DATABASE_URL=... npx vitest run apps/server/src/api/core/account-delete.integration.test.ts`.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { beginCompanionUsage } from '@dhcb/core-billing/usage'
import { deleteAccount } from '@dhcb/core-personal/accountErasureService'

const DATABASE_URL = process.env.DATABASE_URL

const authState = { userId: '' }
vi.mock('@dhcb/core-auth/security', () => ({
  getCorsHeaders: () => ({}),
  SECURITY_HEADERS: {},
  checkRateLimit: async () => true,
  validateAuth: async () => ({ userId: authState.userId }),
  logSecurityEvent: () => undefined,
}))

/** Dài hơn `deadlock_timeout` (mặc định 1 giây) của Postgres. */
const PAST_DEADLOCK_TIMEOUT_MS = 1200

describe.skipIf(!DATABASE_URL)('xoá tài khoản khi còn yêu cầu đang chạy (Postgres thật)', () => {
  let pool: Pool
  const cleanupUsers: string[] = []

  beforeAll(() => {
    pool = new Pool({ connectionString: DATABASE_URL })
  })

  afterAll(async () => {
    await pool.query('delete from public.users where id = any($1::uuid[])', [cleanupUsers])
    await pool.end()
    await getPgPool().end()
  })

  async function seedUser(): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.users (email) values ($1) returning id`,
      [`acct-0778-race-${randomBytes(6).toString('hex')}@example.test`],
    )
    const id = rows[0]!.id
    cleanupUsers.push(id)
    return id
  }

  async function waitForLockWaiters(count: number): Promise<void> {
    for (let i = 0; i < 300; i++) {
      const { rows } = await pool.query<{ n: number }>(
        `select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`,
      )
      if ((rows[0]?.n ?? 0) >= count) return
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    throw new Error(`không thấy đủ ${count} phiên chờ khoá`)
  }

  /**
   * Pool cho `deleteAccount`: ngay sau câu khoá `public.users` của lượt ĐẦU thì chạy `interleave`,
   * đợi đủ phiên bị chặn, rồi đợi quá `deadlock_timeout` — nhờ vậy lượt dò deadlock của bên kia đã
   * chạy xong trước khi vòng khoá hình thành, và Postgres chắc chắn huỷ đúng transaction XOÁ.
   */
  function interleavedPool(interleave: () => void, waiters: number): Pool {
    let fired = false
    return {
      connect: async (): Promise<PoolClient> => {
        const client = await pool.connect()
        const realQuery = client.query.bind(client) as (
          sql: string,
          params?: unknown[],
        ) => Promise<unknown>
        const patched = Object.create(client) as PoolClient
        Object.assign(patched, {
          query: async (sql: string, params?: unknown[]) => {
            const result = await realQuery(sql, params)
            if (!fired && sql.endsWith('from public.users where id = $1 for update')) {
              fired = true
              interleave()
              await waitForLockWaiters(waiters)
              await new Promise((resolve) => setTimeout(resolve, PAST_DEADLOCK_TIMEOUT_MS))
            }
            return result
          },
          release: () => client.release(),
        })
        return patched
      },
    } as unknown as Pool
  }

  async function leftovers(userId: string): Promise<Record<string, number>> {
    const { rows } = await pool.query<Record<string, number>>(
      `select
         (select count(*)::int from public.users where id = $1) as users,
         (select count(*)::int from english.learning_progress where user_id = $1) as progress,
         (select count(*)::int from public.sync_receipts where user_id = $1) as receipts,
         (select count(*)::int from public.daily_usage where user_id = $1) as usage,
         (select count(*)::int from public.companion_pending_usage where user_id = $1) as pending`,
      [userId],
    )
    return rows[0]!
  }

  const NOTHING_LEFT = { users: 0, progress: 0, receipts: 0, usage: 0, pending: 0 }

  it('đồng bộ tiến độ chạy đúng lúc xoá ⇒ cả hai thành công, không còn dữ liệu', async () => {
    const userId = await seedUser()
    authState.userId = userId
    await pool.query('insert into english.learning_progress (user_id) values ($1)', [userId])
    const handler = (await import('./progress.js')).default
    const warn = vi.spyOn(console, 'warn')
    let syncing: Promise<Response> | undefined
    const interleaved = interleavedPool(() => {
      syncing = handler(
        new Request('http://localhost/api/progress', {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: 'Bearer x' },
          body: JSON.stringify({
            learned: ['cat'],
            sync: {
              attemptId: `att-0778-${randomBytes(8).toString('hex')}`,
              baseVersion: 1,
              clientUpdatedAt: new Date().toISOString(),
            },
          }),
        }),
      )
    }, 1)

    try {
      await expect(deleteAccount(interleaved, userId)).resolves.toMatchObject({
        tableCounts: { 'public.sync_receipts.user_id': { action: 'delete', rows: 1 } },
      })
      expect((await syncing!).status).toBe(200)
      expect(warn.mock.calls.flat().join(' ')).toContain('40P01')
      expect(await leftovers(userId)).toEqual(NOTHING_LEFT)
    } finally {
      warn.mockRestore()
      await syncing?.catch(() => undefined)
    }
  })

  it('hai lượt chat bắt đầu đúng lúc xoá ⇒ xoá vẫn thành công, không còn dữ liệu', async () => {
    const userId = await seedUser()
    await pool.query(
      `insert into public.daily_usage (user_id, day, subject, chat_count)
       values ($1, to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 'english', 1)`,
      [userId],
    )
    let beginning: Promise<Awaited<ReturnType<typeof beginCompanionUsage>>[]> | undefined
    const interleaved = interleavedPool(() => {
      beginning = Promise.all([beginCompanionUsage(userId), beginCompanionUsage(userId)])
    }, 2)

    try {
      const { tableCounts } = await deleteAccount(interleaved, userId)
      // Lượt xoá chạy lại có thể kẹt khoá lần nữa với lượt chat thứ hai, và Postgres được huỷ bên nào
      // cũng đúng. Vì vậy không đòi cả hai lượt chat thành công; điều phải đúng là lượt nào báo
      // thành công thì đã ghi thật và bị xoá, lượt nào bị huỷ thì báo thất bại và không để lại gì.
      const accepted = (await beginning!).filter((r) => r.ok).length
      expect(tableCounts['public.companion_pending_usage.user_id']).toEqual({
        action: 'delete',
        rows: accepted,
      })
      expect(accepted).toBeGreaterThan(0)
      expect(await leftovers(userId)).toEqual(NOTHING_LEFT)
    } finally {
      await beginning?.catch(() => undefined)
    }
  })
})
