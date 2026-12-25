// @vitest-environment node
// Cảnh báo sự cố trên Postgres THẬT (changelog 0782, migration 0101). Khoá "một tiến trình gửi" và
// cộng dồn số đếm chỉ chứng minh được trên CSDL thật; `pg` giả không chứng minh được.
//
// Job `unit` của CI không có Postgres nên tự bỏ qua khi thiếu DATABASE_URL; job `sql-prepare` chạy thật.
// Chạy tay: tạo DB trống, `npm run migrate:pg`, rồi
// `DATABASE_URL=... npx vitest run apps/server/src/api/_lib/opsAlerts.integration.test.ts`.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool } from 'pg'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { vnDateStr } from '@dhcb/core-db/date'
import {
  flushProviderOutcomes,
  recordProviderOutcome,
  resetProviderOutcomes,
} from '@dhcb/core-ai/providerHealth'
import { getOpsAlertStatus, opsAlertRecipients, runOpsAlertCheck } from './opsAlerts.js'
import type { BackupProbe } from './opsAlertRules.js'

const DATABASE_URL = process.env.DATABASE_URL
const MAIL_TO = 'chu-du-an@example.test'

describe.skipIf(!DATABASE_URL)('cảnh báo sự cố (Postgres thật)', () => {
  // Mỗi pool đóng vai một tiến trình PM2.
  let a: Pool
  let b: Pool
  const sendMail = vi.fn()
  const freshBackup = (): Promise<BackupProbe> =>
    Promise.resolve({ kind: 'listed', newest: new Date() })
  const deps = {
    probeKey: vi.fn(() => Promise.resolve(200)),
    probeBackup: vi.fn(freshBackup),
    sendMail,
  }

  beforeAll(() => {
    a = new Pool({ connectionString: DATABASE_URL, max: 3 })
    b = new Pool({ connectionString: DATABASE_URL, max: 3 })
  })
  afterAll(async () => {
    await a.end()
    await b.end()
    await getPgPool().end()
  })

  beforeEach(async () => {
    vi.stubEnv('OPS_ALERT_EMAIL', MAIL_TO)
    vi.stubEnv('ANTHROPIC_API_KEY', 'khoa-gia')
    vi.stubEnv('GROQ_API_KEY', 'khoa-gia')
    vi.stubEnv('GEMINI_API_KEY', '')
    vi.stubEnv('AI_DAILY_BUDGET_USD', '')
    resetProviderOutcomes()
    sendMail.mockReset().mockResolvedValue({ status: 'sent' })
    deps.probeKey.mockReset().mockResolvedValue(200)
    deps.probeBackup.mockReset().mockImplementation(freshBackup)
    await a.query('truncate platform.ops_incidents, platform.ai_call_outcomes')
    await a.query(
      `update platform.ops_alert_runner set next_run_at = now(), owner = null,
         last_finished_at = null, mail_failures = 0, mail_retry_at = null`,
    )
  })
  afterEach(() => vi.unstubAllEnvs())

  /** Dời mọi mốc đã lưu về quá khứ: giống như thời gian đã trôi `minutes` phút. */
  async function passTime(minutes: number) {
    const back = `- make_interval(mins => ${minutes})`
    await a.query(
      `update platform.ops_incidents set opened_at = opened_at ${back},
         last_bad_at = last_bad_at ${back}, last_good_at = last_good_at ${back},
         last_checked_at = last_checked_at ${back}, resolved_at = resolved_at ${back},
         last_notified_at = last_notified_at ${back},
         resolved_notified_at = resolved_notified_at ${back}`,
    )
    await a.query(
      `update platform.ops_alert_runner set next_run_at = next_run_at ${back},
         mail_retry_at = mail_retry_at ${back}`,
    )
    await a.query(
      `update platform.ai_call_outcomes set bucket = bucket ${back}, last_at = last_at ${back}`,
    )
  }
  const subjects = () => sendMail.mock.calls.map((c) => (c[0] as { subject: string }).subject)

  it('khoá AI bị từ chối: một thư bắt đầu, nhắc sau 24 giờ, một thư hồi phục', async () => {
    deps.probeKey.mockResolvedValue(401)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    expect(await runOpsAlertCheck(a, deps)).toBeNull() // chưa tới lượt kế

    await passTime(6)
    // "Khởi động lại": tiến trình khác, kết nối khác, trạng thái vẫn còn.
    expect(await runOpsAlertCheck(b, deps)).toEqual({ open: ['primary_ai'], mail: 'none' })
    await passTime(24 * 60)
    expect((await runOpsAlertCheck(b, deps))?.mail).toBe('sent')

    deps.probeKey.mockResolvedValue(200)
    await passTime(31)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'sent' })
    await passTime(6)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('none')
    expect(subjects()).toEqual([
      '[DHCB] SỰ CỐ: AI chính (Claude)',
      '[DHCB] VẪN CÒN SỰ CỐ: AI chính (Claude)',
      '[DHCB] ĐÃ HỒI PHỤC: AI chính (Claude)',
    ])
  })

  it('nhiều tiến trình cùng tới lượt: chỉ một tiến trình kiểm và gửi, lặp 20 lần', async () => {
    deps.probeKey.mockResolvedValue(401)
    for (let i = 0; i < 20; i++) {
      await a.query('truncate platform.ops_incidents')
      await a.query('update platform.ops_alert_runner set next_run_at = now()')
      sendMail.mockClear()
      const runs = await Promise.all([a, b, a, b].map((pool) => runOpsAlertCheck(pool, deps)))
      expect(runs.filter(Boolean)).toHaveLength(1)
      expect(sendMail).toHaveBeenCalledTimes(1)
    }
  })

  it('đang gửi thư chậm thì tiến trình khác không gửi trùng, kể cả khi quá 10 phút', async () => {
    deps.probeKey.mockResolvedValue(401)
    let accept: (result: { status: string }) => void = () => {}
    sendMail.mockImplementationOnce(() => new Promise((resolve) => (accept = resolve)))
    const slow = runOpsAlertCheck(a, deps)
    await vi.waitFor(() => expect(sendMail).toHaveBeenCalledTimes(1))
    await a.query(
      `update platform.ops_alert_runner set next_run_at = next_run_at - interval '15 minutes'`,
    )
    expect(await runOpsAlertCheck(b, deps)).toBeNull()
    accept({ status: 'sent' })
    expect((await slow)?.mail).toBe('sent')
  })

  it('tiến trình chết giữa chừng: hết hạn giữ thì tiến trình khác làm tiếp', async () => {
    deps.probeKey.mockRejectedValue(new Error('x'))
    deps.probeBackup.mockResolvedValue({ kind: 'missing_config' })
    await a.query(
      `update platform.ops_alert_runner set owner = gen_random_uuid(),
         next_run_at = now() + interval '10 minutes'`,
    )
    expect(await runOpsAlertCheck(b, deps)).toBeNull()
    await passTime(11)
    expect(await runOpsAlertCheck(b, deps)).toEqual({ open: ['backup'], mail: 'sent' })
  })

  it('mất lượt giữa chừng thì không ghi đè trạng thái và không gửi', async () => {
    deps.probeKey.mockImplementation(async () => {
      await b.query('update platform.ops_alert_runner set owner = gen_random_uuid()')
      return 401
    })
    expect(await runOpsAlertCheck(a, deps)).toBeNull()
    expect(sendMail).not.toHaveBeenCalled()
    expect((await a.query('select 1 from platform.ops_incidents')).rowCount).toBe(0)
  })

  it('gửi hỏng: giãn cách rồi thử lại tới khi được, không đánh dấu đã gửi', async () => {
    deps.probeKey.mockResolvedValue(401)
    sendMail.mockResolvedValueOnce({ status: 'error' }).mockRejectedValueOnce(new Error('x'))
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('failed')
    await passTime(6)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('waiting') // chờ 10 phút
    await passTime(6)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('failed')
    await passTime(15)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('waiting') // lần hai chờ 20 phút
    await passTime(6)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('sent')
    expect(sendMail).toHaveBeenCalledTimes(3)
  })

  it('hai tiến trình cộng số đếm cùng lúc không mất lượt; lượt thật bị từ chối mở sự cố', async () => {
    const flushes: Promise<void>[] = []
    for (let i = 0; i < 40; i++) {
      recordProviderOutcome('anthropic', 'credit')
      recordProviderOutcome('groq', 'ok')
      flushes.push(flushProviderOutcomes(i % 2 ? a : b))
    }
    await Promise.all(flushes)
    const { rows } = await a.query<{ outcome: string; calls: number }>(
      `select outcome, sum(calls)::int as calls from platform.ai_call_outcomes
        group by outcome order by outcome`,
    )
    expect(rows).toEqual([
      { outcome: 'credit', calls: 40 },
      { outcome: 'ok', calls: 40 },
    ])
    expect((await runOpsAlertCheck(a, deps))?.open).toEqual(['primary_ai'])
    const text = (sendMail.mock.calls[0]![0] as { text: string }).text
    expect(text).toContain('hết số dư')
    expect(text).not.toContain('khoa-gia')
  })

  it('mọi AI hỏng: hai sự cố gộp trong một thư', async () => {
    for (let i = 0; i < 2; i++) {
      recordProviderOutcome('anthropic', 'key')
      recordProviderOutcome('groq', 'error')
    }
    deps.probeKey.mockResolvedValue(401)
    await flushProviderOutcomes(a)
    expect((await runOpsAlertCheck(a, deps))?.open.sort()).toEqual(['all_ai', 'primary_ai'])
    expect(subjects()).toEqual(['[DHCB] 2 thông báo vận hành'])
  })

  it('vượt ngân sách AI trong ngày', async () => {
    const day = vnDateStr()
    const insert = `insert into platform.ai_token_usage_daily (day, provider, model, mode, calls, cost_usd)
      values ($1, 'anthropic', 'it-0782', 'it-0782', 1, 1000)`
    await a.query(insert, [day])
    try {
      expect((await runOpsAlertCheck(a, deps))?.open).toEqual([]) // chưa đặt ngưỡng
      vi.stubEnv('AI_DAILY_BUDGET_USD', '1000')
      await passTime(6)
      expect((await runOpsAlertCheck(a, deps))?.open).toEqual(['ai_budget'])
    } finally {
      await a.query(`delete from platform.ai_token_usage_daily where model = 'it-0782'`)
    }
  })

  it('bản sao lưu: hỏi R2 mỗi giờ một lần, R2 ném lỗi vẫn báo', async () => {
    await runOpsAlertCheck(a, deps)
    await passTime(6)
    await runOpsAlertCheck(a, deps)
    expect(deps.probeBackup).toHaveBeenCalledTimes(1)
    deps.probeBackup.mockRejectedValue(new Error('x'))
    await passTime(130)
    expect((await runOpsAlertCheck(a, deps))?.open).toEqual(['backup'])
  })

  it('chưa có người nhận: vẫn mở sự cố cho /admin, có người nhận thì gửi ngay lượt sau', async () => {
    vi.stubEnv('OPS_ALERT_EMAIL', '')
    vi.stubEnv('ADMIN_USER_IDS', '')
    deps.probeKey.mockResolvedValue(401)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('no_recipient')
    const status = await getOpsAlertStatus(a)
    expect(status.open.map((i) => i.kind)).toEqual(['primary_ai'])
    expect(status.recipientCount).toBe(0)
    expect(status.lastCheckedAt).toBeInstanceOf(Date)
    expect(status.checkStale).toBe(false)
    await a.query(
      `update platform.ops_alert_runner set last_finished_at = now() - interval '51 minutes'`,
    )
    expect((await getOpsAlertStatus(a)).checkStale).toBe(true)
    vi.stubEnv('OPS_ALERT_EMAIL', MAIL_TO)
    await passTime(6)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('sent')
  })

  it('người nhận mặc định là email tài khoản admin; biến môi trường được ưu tiên', async () => {
    const { rows } = await a.query<{ id: string }>(
      `insert into public.users (email, password_hash) values ('admin-0782@example.test', 'x')
       returning id`,
    )
    const id = rows[0]!.id
    try {
      vi.stubEnv('ADMIN_USER_IDS', ` ${id} , khong-phai-uuid`)
      expect(await opsAlertRecipients(a)).toEqual([MAIL_TO])
      vi.stubEnv('OPS_ALERT_EMAIL', 'sai-dinh-dang')
      expect(await opsAlertRecipients(a)).toEqual(['admin-0782@example.test'])
    } finally {
      await a.query('delete from public.users where id = $1', [id])
    }
  })

  it('số đếm cũ hơn 7 ngày được dọn', async () => {
    recordProviderOutcome('groq', 'ok', Date.now() - 8 * 86_400_000)
    recordProviderOutcome('groq', 'ok')
    await flushProviderOutcomes(a)
    await runOpsAlertCheck(a, deps)
    expect((await a.query('select 1 from platform.ai_call_outcomes')).rowCount).toBe(1)
  })
})
