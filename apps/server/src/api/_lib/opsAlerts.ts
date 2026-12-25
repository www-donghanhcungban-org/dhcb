// api/_lib/opsAlerts.ts — Tự kiểm sự cố theo lịch và gửi thư cho chủ dự án.
// Đặc tả: docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md · Luật: opsAlertRules.ts
//
// MỌI tiến trình trong cụm PM2 đều gọi `runOpsAlertCheck()` mỗi phút, nhưng chỉ tiến trình giành được
// dòng `platform.ops_alert_runner` (UPDATE có điều kiện) mới kiểm và gửi. Giành theo hạn thời gian chứ
// không giữ khoá phiên: không chiếm kết nối lúc chờ SMTP, chạy được qua PgBouncer, và tiến trình chết
// giữa chừng thì tiến trình khác tự làm tiếp khi hết hạn.
//
// Trạng thái ghi vào CSDL TRƯỚC khi gửi, "đã gửi" chỉ ghi SAU khi máy chủ thư nhận. Vì vậy thư không bao
// giờ mất vì lỗi gửi; chết đúng giữa hai bước đó thì có thể nhận trùng một thư.

import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import {
  flushProviderOutcomes,
  recordProviderOutcome,
  type HealthProvider,
} from '@dhcb/core-ai/providerHealth'
import { getDailyBudgetUsd, getDailyCostUsd } from '@dhcb/core-ai/aiTokenUsage'
import { hasGroqKey } from '@dhcb/core-ai/groqKeyPool'
import { vnDateStr } from '@dhcb/core-db/date'
import { isMailerConfigured, type MailStatus } from '@dhcb/core-http/mailer'
import { sendMailWithQuota } from '@dhcb/core-http/mailQuota'
import { siteUrl } from '../../siteOrigin.js'
import { anthropicModelsStatus } from './featureStatusChecks.js'
import {
  INCIDENT_TITLES,
  OUTCOME_LOOKBACK_MS,
  assessAllAi,
  assessBackup,
  assessBudget,
  assessPrimaryAi,
  composeMail,
  describeIncident,
  dueNotice,
  isSettling,
  markNotified,
  nextIncident,
  type Assessment,
  type BackupProbe,
  type Incident,
  type IncidentKind,
  type Notice,
  type OutcomeRow,
} from './opsAlertRules.js'

const ADMIN_URL = siteUrl('/admin-s')
/** Danh sách bản sao đổi mỗi ngày một lần, hỏi mỗi giờ là đủ. */
const BACKUP_CHECK_INTERVAL_MS = 55 * 60_000
/** Bình thường 5 phút một lượt; 45 phút là lâu nhất khi tiến trình chết đúng lúc đang gửi thư. */
const STALE_CHECK_MS = 50 * 60_000
const BACKUP_PREFIX = 'pg-backups/'
const BACKUP_FILE = /^pg-backups\/[^/]+\.sql\.gz(\.enc)?$/
const DEFAULT_BACKUP_MAX_AGE_HOURS = 36
const MAX_BACKUP_PAGES = 20

export interface OpsAlertDeps {
  probeKey: (apiKey: string) => Promise<number>
  probeBackup: () => Promise<BackupProbe>
  sendMail: (mail: { to: string; subject: string; text: string }) => Promise<{ status: MailStatus }>
}

const DEFAULT_DEPS: OpsAlertDeps = {
  probeKey: (apiKey) => anthropicModelsStatus(apiKey),
  probeBackup: newestBackupOnR2,
  sendMail: (mail) => sendMailWithQuota(mail),
}

// ── Người nhận ───────────────────────────────────────────────────────────────

/** OPS_ALERT_EMAIL (nhiều địa chỉ cách nhau dấu phẩy); bỏ trống thì lấy email các tài khoản admin. */
export async function opsAlertRecipients(pool: Pick<Pool, 'query'>): Promise<string[]> {
  const configured = splitList(process.env.OPS_ALERT_EMAIL).filter((e) =>
    /^[^\s@]+@[^\s@]+$/.test(e),
  )
  if (configured.length > 0) return [...new Set(configured)]
  const adminIds = splitList(process.env.ADMIN_USER_IDS)
  if (adminIds.length === 0) return []
  const { rows } = await pool.query<{ email: string }>(
    'select email from public.users where id::text = any($1::text[]) order by email',
    [adminIds],
  )
  return rows.map((r) => r.email)
}

function splitList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

// ── Nguồn số liệu ────────────────────────────────────────────────────────────

export async function newestBackupOnR2(): Promise<BackupProbe> {
  const accountId = process.env.R2_ACCOUNT_ID
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  const bucket = process.env.R2_BACKUP_BUCKET
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return { kind: 'missing_config' }
  try {
    const { S3Client, ListObjectsV2Command } = await import('@aws-sdk/client-s3')
    const client = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
    })
    const deadline = AbortSignal.timeout(30_000)
    let newest: Date | null = null
    let token: string | undefined
    for (let page = 0; page < MAX_BACKUP_PAGES; page++) {
      const res = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: BACKUP_PREFIX,
          ContinuationToken: token,
        }),
        { abortSignal: deadline },
      )
      for (const object of res.Contents ?? []) {
        if (!object.Key || !BACKUP_FILE.test(object.Key) || !object.Size || !object.LastModified)
          continue
        if (!newest || object.LastModified > newest) newest = object.LastModified
      }
      if (!res.IsTruncated) return { kind: 'listed', newest }
      token = res.NextContinuationToken
    }
    // Quá nhiều tệp để đọc hết: chưa chắc đã thấy bản mới nhất nên không kết luận.
    return { kind: 'error' }
  } catch (err) {
    console.error('[ops-alert] không đọc được danh sách bản sao lưu:', errorName(err))
    return { kind: 'error' }
  }
}

function backupMaxAgeHours(): number {
  const value = Number(process.env.BACKUP_MAX_AGE_HOURS)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_BACKUP_MAX_AGE_HOURS
}

/**
 * Lời gọi kiểm khoá miễn phí, ghi cùng chỗ với lượt thật dưới nhóm `probe`. Chỉ hai câu trả lời nói lên
 * điều gì về KHOÁ: 401 và 2xx. Mọi thứ khác (403 với khoá bị giới hạn, 5xx, rớt mạng) thì bỏ qua.
 */
async function probePrimaryKey(pool: Pool, deps: OpsAlertDeps, now: Date): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  const status = apiKey ? await deps.probeKey(apiKey).catch(() => 0) : 401
  if (status === 401) recordProviderOutcome('anthropic', 'key', 'probe', now.getTime())
  else if (status >= 200 && status < 300)
    recordProviderOutcome('anthropic', 'ok', 'probe', now.getTime())
  await flushProviderOutcomes(pool)
}

function configuredProviders(): HealthProvider[] {
  const list: HealthProvider[] = []
  if (process.env.ANTHROPIC_API_KEY) list.push('anthropic')
  if (hasGroqKey()) list.push('groq')
  if (process.env.GEMINI_API_KEY) list.push('gemini')
  return list
}

/** Chỉ tên loại lỗi: thông điệp của SDK/SMTP có thể chứa địa chỉ hoặc tên bucket. */
function errorName(err: unknown): string {
  return err instanceof Error ? err.name : typeof err
}

/** null = loại này không tới lượt kiểm, giữ nguyên dòng cũ. */
async function assessAll(
  pool: Pool,
  deps: OpsAlertDeps,
  previous: Map<IncidentKind, Incident>,
  now: Date,
): Promise<Record<IncidentKind, Assessment | null>> {
  await probePrimaryKey(pool, deps, now)
  const { rows } = await pool.query<OutcomeRow>(
    `select provider, tier, outcome, bucket, calls, last_at as "lastAt"
       from platform.ai_call_outcomes where last_at >= $1`,
    [new Date(now.getTime() - OUTCOME_LOOKBACK_MS)],
  )
  const providers = configuredProviders()
  const primary = previous.get('primary_ai')
  const all = previous.get('all_ai')
  const backup = previous.get('backup')
  const backupDue =
    !backup || now.getTime() - backup.lastCheckedAt.getTime() >= BACKUP_CHECK_INTERVAL_MS
  const [spent, backupProbe] = await Promise.all([
    getDailyCostUsd(vnDateStr(now)),
    backupDue ? deps.probeBackup().catch((): BackupProbe => ({ kind: 'error' })) : null,
  ])
  return {
    primary_ai: assessPrimaryAi({
      configured: providers.includes('anthropic'),
      rows,
      openTiers: primary?.isOpen ? primary.tiers : [],
      now,
    }),
    all_ai: assessAllAi({
      configured: providers,
      rows,
      openLastBadAt: all?.isOpen ? all.lastBadAt : null,
      now,
    }),
    ai_budget: assessBudget(spent, getDailyBudgetUsd()),
    backup: backupProbe
      ? assessBackup({
          probe: backupProbe,
          maxAgeHours: backupMaxAgeHours(),
          lastGoodAt: backup?.lastGoodAt ?? null,
          now,
        })
      : null,
  }
}

// ── Trạng thái trong CSDL ────────────────────────────────────────────────────

async function readIncidents(pool: Pick<Pool, 'query'>): Promise<Incident[]> {
  const { rows } = await pool.query<Incident>(
    `select kind, is_open as "isOpen", reason, tiers, opened_at as "openedAt", last_bad_at as "lastBadAt",
            last_good_at as "lastGoodAt", last_checked_at as "lastCheckedAt",
            resolved_at as "resolvedAt", last_notified_at as "lastNotifiedAt",
            notified, resolved_notified_at as "resolvedNotifiedAt",
            repeats
       from platform.ops_incidents order by kind`,
  )
  return rows
}

/** Chỉ ghi khi vẫn còn giữ lượt; trả false nếu lượt đã sang tiến trình khác. */
async function saveIncidents(pool: Pool, owner: string, incidents: Incident[]): Promise<boolean> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const held = await client.query(
      'select 1 from platform.ops_alert_runner where id = 1 and owner = $1 for update',
      [owner],
    )
    if (held.rowCount === 0) {
      await client.query('rollback')
      return false
    }
    for (const i of incidents)
      await client.query(
        `insert into platform.ops_incidents
           (kind, is_open, reason, opened_at, last_bad_at, last_good_at, last_checked_at,
            resolved_at, last_notified_at, notified, resolved_notified_at, repeats, tiers)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         on conflict (kind) do update set
           is_open = excluded.is_open, reason = excluded.reason, opened_at = excluded.opened_at,
           last_bad_at = excluded.last_bad_at, last_good_at = excluded.last_good_at,
           last_checked_at = excluded.last_checked_at, resolved_at = excluded.resolved_at,
           last_notified_at = excluded.last_notified_at,
           notified = excluded.notified,
           resolved_notified_at = excluded.resolved_notified_at,
           repeats = excluded.repeats, tiers = excluded.tiers`,
        [
          i.kind,
          i.isOpen,
          i.reason,
          i.openedAt,
          i.lastBadAt,
          i.lastGoodAt,
          i.lastCheckedAt,
          i.resolvedAt,
          i.lastNotifiedAt,
          i.notified,
          i.resolvedNotifiedAt,
          i.repeats,
          i.tiers,
        ],
      )
    await client.query('commit')
    return true
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

// ── Một lượt kiểm ────────────────────────────────────────────────────────────

export type MailOutcome = 'none' | 'sent' | 'failed' | 'waiting' | 'no_recipient'
export interface OpsAlertRun {
  open: IncidentKind[]
  mail: MailOutcome
}

/** Trả null khi chưa tới giờ hoặc tiến trình khác đang giữ lượt. */
export async function runOpsAlertCheck(
  pool: Pool,
  overrides: Partial<OpsAlertDeps> = {},
): Promise<OpsAlertRun | null> {
  const deps = { ...DEFAULT_DEPS, ...overrides }
  const owner = randomUUID()
  // Giữ lượt 10 phút: dài hơn hẳn mọi thời gian chờ của phần kiểm.
  const { rows: claimed } = await pool.query<{ now: Date; mail_retry_at: Date | null }>(
    `update platform.ops_alert_runner
        set owner = $1, next_run_at = now() + interval '10 minutes'
      where id = 1 and next_run_at <= now()
      returning now() as now, mail_retry_at`,
    [owner],
  )
  const claim = claimed[0]
  if (!claim) return null
  const now = claim.now

  const previous = new Map((await readIncidents(pool)).map((i) => [i.kind, i]))
  const assessments = await assessAll(pool, deps, previous, now)
  const incidents: Incident[] = []
  for (const [kind, assessment] of Object.entries(assessments) as [
    IncidentKind,
    Assessment | null,
  ][]) {
    const old = previous.get(kind)
    if (assessment) incidents.push(nextIncident(kind, old, assessment, now))
    else if (old) incidents.push(old)
  }
  if (!(await saveIncidents(pool, owner, incidents))) return null

  const notices = incidents.flatMap((i) => dueNotice(i) ?? [])
  let mail: MailOutcome = 'none'
  if (notices.length > 0)
    mail =
      claim.mail_retry_at && claim.mail_retry_at > now
        ? 'waiting'
        : await deliver(pool, deps, owner, notices, now)

  await pool.query(`delete from platform.ai_call_outcomes where bucket < now() - interval '7 days'`)
  // Gửi hỏng thì giãn dần: 10, 20, 40… tối đa 320 phút, để không đốt hạn mức thư trong ngày.
  await pool.query(
    `update platform.ops_alert_runner
        set owner = null, next_run_at = now() + interval '5 minutes', last_finished_at = now(),
            mail_retry_at = case when $2 = 'failed'
              then now() + interval '5 minutes' * power(2, least(mail_failures + 1, 6))
              when $2 = 'sent' then null else mail_retry_at end,
            mail_failures = case when $2 = 'failed' then mail_failures + 1
              when $2 = 'sent' then 0 else mail_failures end
      where id = 1 and owner = $1`,
    [owner, mail],
  )
  return { open: incidents.filter((i) => i.isOpen).map((i) => i.kind), mail }
}

async function deliver(
  pool: Pool,
  deps: OpsAlertDeps,
  owner: string,
  notices: Notice[],
  now: Date,
): Promise<MailOutcome> {
  const recipients = await opsAlertRecipients(pool)
  if (recipients.length === 0) return 'no_recipient'
  // SMTP treo có thể tới hơn 10 phút mỗi kênh: gia hạn lượt để tiến trình khác không gửi trùng.
  const { rowCount } = await pool.query(
    `update platform.ops_alert_runner set next_run_at = now() + interval '45 minutes'
      where id = 1 and owner = $1`,
    [owner],
  )
  if (rowCount === 0) return 'waiting'
  const mail = composeMail(notices, ADMIN_URL)
  const results = await Promise.all(
    recipients.map((to) =>
      deps
        .sendMail({ to, ...mail })
        .then((r) => r.status)
        .catch((): MailStatus => 'error'),
    ),
  )
  if (!results.includes('sent')) return 'failed'
  await saveIncidents(
    pool,
    owner,
    notices.map((n) => markNotified(n, now)),
  )
  return 'sent'
}

// ── Cho /admin ───────────────────────────────────────────────────────────────

export interface OpsAlertStatus {
  /** Lượt tự kiểm gần nhất chạy xong; null = chưa chạy lần nào. */
  lastCheckedAt: Date | null
  /** Đã quá lâu không có lượt nào xong: bộ tự kiểm đã dừng, danh sách sự cố có thể cũ. */
  checkStale: boolean
  mailConfigured: boolean
  recipientCount: number
  open: {
    kind: IncidentKind
    title: string
    problem: string
    action: string
    openedAt: Date | null
    /** Giờ của lượt lỗi cuối. */
    lastBadAt: Date | null
    /** Đã chạy lại được, đang chờ đủ yên để đóng. */
    settling: boolean
  }[]
}

export async function getOpsAlertStatus(pool: Pick<Pool, 'query'>): Promise<OpsAlertStatus> {
  const { rows } = await pool.query<{ last_finished_at: Date | null }>(
    'select last_finished_at from platform.ops_alert_runner where id = 1',
  )
  const incidents = await readIncidents(pool)
  const lastCheckedAt = rows[0]?.last_finished_at ?? null
  return {
    lastCheckedAt,
    checkStale: !lastCheckedAt || Date.now() - lastCheckedAt.getTime() > STALE_CHECK_MS,
    mailConfigured: isMailerConfigured() || isMailerConfigured('fallback'),
    recipientCount: (await opsAlertRecipients(pool)).length,
    open: incidents.flatMap((i) =>
      i.isOpen && i.reason
        ? [
            {
              kind: i.kind,
              title: INCIDENT_TITLES[i.kind],
              ...describeIncident(i),
              openedAt: i.openedAt,
              lastBadAt: i.lastBadAt,
              settling: isSettling(i),
            },
          ]
        : [],
    ),
  }
}
