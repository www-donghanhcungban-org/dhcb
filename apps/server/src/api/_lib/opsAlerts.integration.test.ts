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
  recordAnthropicOutcome,
  recordProviderOutcome,
  resetProviderOutcomes,
  type CallOutcome,
  type HealthTier,
} from '@dhcb/core-ai/providerHealth'
import { callGroqChatWithKeyPool } from '@dhcb/core-ai/chatProviders'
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
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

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
    // Dời hai bước: dời thẳng thì khung mới có thể trùng khoá chính với khung cũ chưa dời.
    await a.query(
      `update platform.ai_call_outcomes set bucket = bucket ${back} - interval '1000 years',
         last_at = last_at ${back}`,
    )
    await a.query(`update platform.ai_call_outcomes set bucket = bucket + interval '1000 years'`)
  }
  /** Một lượt thật (mặc định ở nhóm trò chuyện), ghi thẳng xuống CSDL. */
  async function realCall(outcome: CallOutcome, tier: HealthTier = 'fast') {
    recordProviderOutcome('anthropic', outcome, tier)
    await flushProviderOutcomes(a)
  }
  /** Khoá chết: lượt thật và lời gọi kiểm cùng bị từ chối. */
  async function keyDies() {
    deps.probeKey.mockResolvedValue(401)
    await realCall('key')
  }
  async function keyWorks() {
    deps.probeKey.mockResolvedValue(200)
    await realCall('ok')
  }
  const subjects = () => sendMail.mock.calls.map((c) => (c[0] as { subject: string }).subject)

  it('khoá AI bị từ chối: một thư bắt đầu, nhắc sau 24 giờ, một thư hồi phục', async () => {
    await keyDies()
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    expect(await runOpsAlertCheck(a, deps)).toBeNull() // chưa tới lượt kế

    await passTime(6)
    // "Khởi động lại": tiến trình khác, kết nối khác, trạng thái vẫn còn.
    expect(await runOpsAlertCheck(b, deps)).toEqual({ open: ['primary_ai'], mail: 'none' })
    await passTime(24 * 60)
    expect((await runOpsAlertCheck(b, deps))?.mail).toBe('sent')

    await passTime(6)
    await keyWorks()
    await runOpsAlertCheck(a, deps)
    expect((await getOpsAlertStatus(a)).open).toMatchObject([
      { kind: 'primary_ai', settling: true },
    ])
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
    await keyDies()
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
    await keyDies()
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
    await keyDies()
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

  it('hai tiến trình cộng số đếm cùng lúc không mất lượt; hết số dư kéo dài thì mở sự cố', async () => {
    recordProviderOutcome('anthropic', 'credit', 'smart')
    await flushProviderOutcomes(a)
    await passTime(31)
    const flushes: Promise<void>[] = []
    for (let i = 0; i < 40; i++) {
      recordProviderOutcome('anthropic', 'credit', 'smart')
      recordProviderOutcome('groq', 'ok')
      flushes.push(flushProviderOutcomes(i % 2 ? a : b))
    }
    await Promise.all(flushes)
    const { rows } = await a.query<{ outcome: string; calls: number }>(
      `select outcome, sum(calls)::int as calls from platform.ai_call_outcomes
        group by outcome order by outcome`,
    )
    expect(rows).toEqual([
      { outcome: 'credit', calls: 41 },
      { outcome: 'ok', calls: 40 },
    ])
    expect((await runOpsAlertCheck(a, deps))?.open).toEqual(['primary_ai'])
    const text = (sendMail.mock.calls[0]![0] as { text: string }).text
    expect(text).toContain('hết số dư')
    expect(text).not.toContain('khoa-gia')
  })

  it('mọi AI hỏng: hai sự cố gộp trong một thư; thêm AI mới chưa ai dùng thì chưa phải là hết', async () => {
    // Thời gian ảo được dời ở CSDL; giữ cùng mốc wall-clock để tái hiện ca hai lượt cùng ms.
    const recordedAt = Date.now()
    recordProviderOutcome('groq', 'ok', '', recordedAt)
    // Ghi lượt tốt trước khi passTime dời giờ; dữ liệu chờ trong RAM không được dời.
    await flushProviderOutcomes(a)
    deps.probeKey.mockResolvedValue(401)
    for (let i = 0; i < 2; i++) {
      await passTime(11)
      recordProviderOutcome('groq', 'credit', '', recordedAt)
      await realCall('key')
    }
    expect((await runOpsAlertCheck(a, deps))?.open.sort()).toEqual(['all_ai', 'primary_ai'])
    expect(subjects()).toEqual(['[DHCB] 2 thông báo vận hành'])
    vi.stubEnv('GEMINI_API_KEY', 'khoa-gia')
    await passTime(40)
    expect((await runOpsAlertCheck(a, deps))?.open.sort()).toEqual(['all_ai', 'primary_ai'])
    recordProviderOutcome('gemini', 'ok')
    await flushProviderOutcomes(a)
    await passTime(6)
    // Hai loại đóng riêng: AI dự phòng chạy được không nói gì về AI chính.
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    expect(subjects()[1]).toBe('[DHCB] ĐÃ HỒI PHỤC: Toàn bộ AI')
  })

  it('mọi AI hỏng, một lượt được rồi lại lỗi hết: không báo hồi phục; chạy lại hẳn thì báo', async () => {
    const step = async (groq: CallOutcome) => {
      recordProviderOutcome('groq', groq)
      await realCall('error')
      const run = await runOpsAlertCheck(a, deps)
      await passTime(11)
      return run
    }
    for (let i = 0; i < 4; i++) await step('error')
    expect((await getOpsAlertStatus(a)).open.map((o) => o.kind)).toContain('all_ai')
    // Lượt lỗi đầu tiên ở đây đến sau hơn 30 phút yên: lượt gần nhất của mọi AI đều lỗi, chưa phải hết.
    for (const groq of ['ok', 'ok', 'error', 'error'] as const)
      expect((await step(groq))?.open).toContain('all_ai')
    for (let i = 0; i < 7; i++) await step('ok')
    expect((await getOpsAlertStatus(a)).open.map((o) => o.kind)).not.toContain('all_ai')
    expect(subjects().filter((s) => s.includes('ĐÃ HỒI PHỤC'))).toEqual([
      '[DHCB] ĐÃ HỒI PHỤC: Toàn bộ AI',
    ])
  })

  it.each([
    ['bể 3 khoá có 2 khoá hỏng', 'k1,k2,k3', 'm', { k1: 429, k3: 401 }],
    ['bể 2 model có model đầu đã bị gỡ', 'k1', 'model-cu,model-moi', { 'model-cu': 404 }],
  ])(
    'Groq, %s: sập rồi chạy lại thì đóng, sập lần hai có thư',
    async (_name, keys, models, faults: Record<string, number>) => {
      vi.stubEnv('GROQ_API_KEY', keys)
      let up = true
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, init: { headers: Record<string, string>; body: string }) => {
          const { model } = JSON.parse(init.body) as { model: string }
          const status = up ? (faults[init.headers.Authorization!.slice(7)] ?? faults[model]) : 503
          return Promise.resolve(
            status
              ? new Response('', { status })
              : new Response(JSON.stringify({ choices: [{ message: { content: 'chào' } }] })),
          )
        }),
      )
      /** Mỗi 10 phút một người dùng: Claude từ chối, rồi tới Groq qua đúng hàm thật. */
      const hours = async (count: number, groqUp: boolean) => {
        up = groqUp
        for (let i = 0; i < count * 6; i++) {
          await realCall('key')
          const reply = await callGroqChatWithKeyPool(models, '', [], 10)
          expect(reply.kind === 'success').toBe(groqUp)
          await flushProviderOutcomes(a)
          await runOpsAlertCheck(a, deps)
          await passTime(10)
        }
      }
      const allAi = () => subjects().filter((s) => s.includes('Toàn bộ AI'))
      const isOpen = async () =>
        (await getOpsAlertStatus(a)).open.some((incident) => incident.kind === 'all_ai')
      await hours(1, true)
      expect(await isOpen()).toBe(false)
      await hours(1, false)
      expect(await isOpen()).toBe(true)
      await hours(3, true)
      expect(await isOpen()).toBe(false)
      await hours(1, false)
      expect(allAi()).toEqual([
        '[DHCB] SỰ CỐ: Toàn bộ AI',
        '[DHCB] ĐÃ HỒI PHỤC: Toàn bộ AI',
        '[DHCB] SỰ CỐ: Toàn bộ AI',
      ])
    },
  )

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
      // Bỏ ngưỡng khi sự cố đang mở: hết ngay, không nhắc nữa.
      vi.stubEnv('AI_DAILY_BUDGET_USD', '')
      await passTime(24 * 60)
      expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'none' })
      expect((await getOpsAlertStatus(a)).open).toEqual([])
      expect(sendMail).toHaveBeenCalledTimes(1)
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
    await passTime(60)
    expect((await runOpsAlertCheck(a, deps))?.open).toEqual([])
    await passTime(60)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['backup'], mail: 'sent' })
  })

  it('bản sao đã cũ, R2 lỗi đúng một lượt: vẫn là sự cố bản sao cũ, không thêm thư', async () => {
    deps.probeBackup.mockResolvedValue({ kind: 'listed', newest: new Date(0) })
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['backup'], mail: 'sent' })
    deps.probeBackup.mockResolvedValueOnce({ kind: 'error' })
    await passTime(60)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['backup'], mail: 'none' })
    await passTime(60)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['backup'], mail: 'none' })
    expect((await getOpsAlertStatus(a)).open[0]!.problem).toContain('quá cũ')
  })

  it('R2 lỗi tạm thời sau lần đọc tốt gần đây thì chưa phải sự cố', async () => {
    await runOpsAlertCheck(a, deps)
    deps.probeBackup.mockResolvedValue({ kind: 'error' })
    await passTime(60)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'none' })
    expect(deps.probeBackup).toHaveBeenCalledTimes(2)
  })

  it('model thông minh hỏng hẳn trong khi model nhanh chạy tốt: báo; chạy lại được: hết', async () => {
    const NOT_FOUND = { kind: 'api_error', status: 404, message: '' } as const
    for (let i = 0; i < 9; i++) {
      recordAnthropicOutcome({ kind: 'success' }, 'fast')
      recordAnthropicOutcome({ kind: 'success' }, 'fast')
      recordAnthropicOutcome(NOT_FOUND, 'smart')
      await flushProviderOutcomes(a)
      await passTime(5)
    }
    expect((await runOpsAlertCheck(a, deps))?.open).toEqual(['primary_ai'])
    await passTime(61) // các lượt lỗi ra khỏi khoảng tính tỉ lệ một giờ
    recordAnthropicOutcome({ kind: 'success' }, 'smart')
    await flushProviderOutcomes(a)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'sent' })
  })

  it('tái phát ngay sau hồi phục: qua khởi động lại vẫn nhớ, lần sau phải yên lâu hơn mới đóng', async () => {
    const step = async (change: () => Promise<void>, minutes: number) => {
      await change()
      const run = await runOpsAlertCheck(a, deps)
      await passTime(minutes)
      return run
    }
    await step(keyDies, 31)
    expect(await step(keyWorks, 6)).toEqual({ open: [], mail: 'sent' })
    expect(await step(keyDies, 31)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    expect(await step(keyWorks, 90)).toEqual({ open: ['primary_ai'], mail: 'none' })
    expect(await step(keyWorks, 6)).toEqual({ open: [], mail: 'sent' })
  })

  it('AI chính hỏng 100% mà mỗi 90 phút mới có một buổi ngắn: vẫn có thư', async () => {
    for (let session = 0; session < 3; session++) {
      for (let i = 0; i < 4; i++) recordProviderOutcome('anthropic', 'error', 'smart')
      await flushProviderOutcomes(a)
      await runOpsAlertCheck(a, deps)
      await passTime(90)
    }
    expect(subjects()).toEqual(['[DHCB] SỰ CỐ: AI chính (Claude)'])
  })

  it('lượt thật bị từ chối khoá nhiều giờ mà lời gọi kiểm vẫn trả 200: vẫn có thư', async () => {
    for (let i = 0; i < 5; i++) {
      await realCall('key')
      await passTime(10)
    }
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    const [incident] = (await getOpsAlertStatus(a)).open
    expect(incident).toMatchObject({ kind: 'primary_ai', settling: false })
    expect(incident!.problem).toContain('trò chuyện')
    // Giờ lỗi cuối là giờ của lượt lỗi, không phải giờ kiểm.
    expect(Date.now() - incident!.lastBadAt!.getTime()).toBeGreaterThan(9 * 60_000)
  })

  it('đã thay khoá mà chưa ai dùng lại: không nhắc; có người dùng được thì đóng', async () => {
    for (let i = 0; i < 5; i++) {
      await keyDies()
      await runOpsAlertCheck(a, deps)
      await passTime(10)
    }
    deps.probeKey.mockResolvedValue(200)
    await passTime(25 * 60)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'none' })
    await passTime(6)
    await realCall('ok')
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'sent' })
    expect(subjects()[1]).toContain('ĐÃ HỒI PHỤC')
  })

  it('khoá chết nhiều giờ, Ưu đãi có đúng một lượt 401: sửa xong thì đóng, chết lại thì có thư ngay', async () => {
    /** 10 phút một nhịp, người dùng gọi cả hai nhóm model. */
    const hours = async (count: number, alive: boolean) => {
      deps.probeKey.mockResolvedValue(alive ? 200 : 401)
      for (let i = 0; i < count * 6; i++) {
        await realCall(alive ? 'ok' : 'key', 'fast')
        await realCall(alive ? 'ok' : 'key', 'smart')
        await runOpsAlertCheck(a, deps)
        await passTime(10)
      }
    }
    await realCall('key', 'offers')
    await hours(2, false)
    await hours(2, true)
    expect((await getOpsAlertStatus(a)).open).toEqual([])
    expect(subjects()).toHaveLength(2)
    await keyDies()
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    expect(subjects()).toEqual([
      '[DHCB] SỰ CỐ: AI chính (Claude)',
      '[DHCB] ĐÃ HỒI PHỤC: AI chính (Claude)',
      '[DHCB] SỰ CỐ: AI chính (Claude)',
    ])
  })

  it('không ai dùng AI: khoá chết vẫn được báo sau 30 phút, khoá tốt lại thì tự đóng', async () => {
    const mails: string[] = []
    for (let i = 0; i < 16; i++) {
      deps.probeKey.mockResolvedValue(i < 8 ? 401 : 200)
      mails.push((await runOpsAlertCheck(a, deps))!.mail)
      await passTime(6)
    }
    expect(mails.indexOf('sent')).toBe(5)
    expect(subjects()).toEqual([
      '[DHCB] SỰ CỐ: AI chính (Claude)',
      '[DHCB] ĐÃ HỒI PHỤC: AI chính (Claude)',
    ])
  })

  it('thiếu khoá AI chính: báo ngay; điền lại khoá tốt thì hết dù chưa có lượt thật', async () => {
    await keyWorks()
    await runOpsAlertCheck(a, deps)
    await passTime(6)
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'sent' })
    expect(deps.probeKey).toHaveBeenCalledTimes(1)
    vi.stubEnv('ANTHROPIC_API_KEY', 'khoa-gia')
    deps.probeKey.mockRejectedValueOnce(new Error('x'))
    await passTime(31)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: ['primary_ai'], mail: 'none' })
    await passTime(6)
    expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'sent' })
  })

  it('có Gemini chưa hỏng thì không báo toàn bộ AI hỏng', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'khoa-gia')
    for (let i = 0; i < 5; i++) {
      recordProviderOutcome('groq', 'key')
      await realCall('credit')
      await passTime(8)
    }
    expect((await runOpsAlertCheck(a, deps))?.open).toEqual(['primary_ai'])
  })

  it('lời gọi kiểm bị 403 (khoá bị giới hạn) không nói lên gì về lượt thật: không báo', async () => {
    deps.probeKey.mockResolvedValue(403)
    for (let i = 0; i < 8; i++) {
      expect(await runOpsAlertCheck(a, deps)).toEqual({ open: [], mail: 'none' })
      await passTime(6)
    }
  })

  it('gửi được thì lần hỏng sau lại chờ từ 10 phút; chờ lâu nhất 320 phút', async () => {
    const wait = async () =>
      (
        await a.query<{ m: number }>(
          `select round(extract(epoch from mail_retry_at - now()) / 60)::int as m
             from platform.ops_alert_runner`,
        )
      ).rows[0]!.m
    await keyDies()
    sendMail.mockResolvedValue({ status: 'error' })
    const waits: number[] = []
    for (let i = 0; i < 8; i++) {
      expect((await runOpsAlertCheck(a, deps))?.mail).toBe('failed')
      waits.push(await wait())
      await passTime(321)
    }
    expect(waits).toEqual([10, 20, 40, 80, 160, 320, 320, 320])
    sendMail.mockResolvedValue({ status: 'sent' })
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('sent')
    sendMail.mockResolvedValue({ status: 'error' })
    await passTime(24 * 60)
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('failed')
    expect(await wait()).toBe(10)
  })

  it('chưa có người nhận: vẫn mở sự cố cho /admin, có người nhận thì gửi ngay lượt sau', async () => {
    vi.stubEnv('OPS_ALERT_EMAIL', '')
    vi.stubEnv('ADMIN_USER_IDS', '')
    await keyDies()
    expect((await runOpsAlertCheck(a, deps))?.mail).toBe('no_recipient')
    const status = await getOpsAlertStatus(a)
    expect(status.open).toMatchObject([{ kind: 'primary_ai', settling: false }])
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
    recordProviderOutcome('groq', 'ok', '', Date.now() - 8 * 86_400_000)
    recordProviderOutcome('groq', 'ok')
    await flushProviderOutcomes(a)
    await runOpsAlertCheck(a, deps)
    const { rowCount } = await a.query(
      `select 1 from platform.ai_call_outcomes where provider = 'groq'`,
    )
    expect(rowCount).toBe(1)
  })
})
