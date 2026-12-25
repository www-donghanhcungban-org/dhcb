// api/_lib/opsAlertRules.ts — Luật THUẦN của cảnh báo sự cố: đọc số liệu → xấu/tốt/chưa biết, rồi mở
// hoặc đóng sự cố và quyết có thư nào phải gửi. Không chạm CSDL, mạng hay đồng hồ, để test được hết.
// Phần chạy (khoá, đọc số liệu, gửi thư) ở opsAlerts.ts.
// Đặc tả: docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md

import type { CallOutcome, HealthProvider } from '@dhcb/core-ai/providerHealth'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Khoảng dữ liệu lượt gọi AI được đọc để xét. */
export const OUTCOME_LOOKBACK_MS = 24 * HOUR
/** Tỉ lệ lỗi tính trên khoảng này. */
export const ERROR_RATE_WINDOW_MS = HOUR
const ERROR_RATE_MIN_CALLS = 5
const ERROR_RATE_THRESHOLD = 0.5
/** Lỗi phải trải ra ít nhất ngần này mới là "kéo dài", không phải một đợt chớp nhoáng. */
const ERROR_RATE_MIN_SPAN_MS = 10 * MINUTE
/** Phải yên ít nhất ngần này sau lần xấu gần nhất mới coi là hồi phục, tránh thư mở/đóng liên tục. */
export const RECOVERY_HOLD_MS = 30 * MINUTE
export const REMINDER_INTERVAL_MS = 24 * HOUR
/** Sự cố đang mở mà đổi sang lý do cần việc khác thì báo lại, cách thư trước ít nhất ngần này. */
const REASON_CHANGE_MIN_GAP_MS = HOUR
/** Đọc danh sách bản sao lỗi tạm thời: chỉ báo "không kiểm được" khi lần tốt gần nhất đã cũ hơn. */
const BACKUP_CHECK_GRACE_MS = 2 * HOUR

export const INCIDENT_KINDS = ['primary_ai', 'all_ai', 'ai_budget', 'backup'] as const
export type IncidentKind = (typeof INCIDENT_KINDS)[number]

export type IncidentReason =
  | 'missing_key'
  | 'key'
  | 'permission'
  | 'credit'
  | 'high_error_rate'
  | 'all_failing'
  | 'no_provider'
  | 'over_budget'
  | 'stale'
  | 'none'
  | 'uncheckable_config'
  | 'uncheckable_error'

/** `unknown` = không có dữ liệu mới: giữ nguyên trạng thái, KHÔNG được coi là hồi phục. */
export type Assessment =
  { state: 'bad'; reason: IncidentReason } | { state: 'ok' } | { state: 'unknown' }

export interface OutcomeRow {
  provider: HealthProvider
  outcome: CallOutcome
  bucket: Date
  calls: number
  lastAt: Date
}

export interface Incident {
  kind: IncidentKind
  isOpen: boolean
  reason: IncidentReason | null
  openedAt: Date | null
  lastBadAt: Date | null
  lastGoodAt: Date | null
  lastCheckedAt: Date
  resolvedAt: Date | null
  lastNotifiedAt: Date | null
  notifiedReason: IncidentReason | null
  resolvedNotifiedAt: Date | null
}

// ── Đánh giá ─────────────────────────────────────────────────────────────────

function lastAt(rows: OutcomeRow[], match: (row: OutcomeRow) => boolean): number {
  return rows.reduce((max, r) => (match(r) ? Math.max(max, r.lastAt.getTime()) : max), 0)
}

export type KeyProbe = 'valid' | 'key' | 'permission' | 'unknown'

export function assessPrimaryAi(input: {
  configured: boolean
  rows: OutcomeRow[]
  probe: KeyProbe
  openReason: IncidentReason | null
  now: Date
}): Assessment {
  if (!input.configured) return { state: 'bad', reason: 'missing_key' }
  if (input.probe === 'key' || input.probe === 'permission')
    return { state: 'bad', reason: input.probe }

  const rows = input.rows.filter((r) => r.provider === 'anthropic')
  const lastOk = lastAt(rows, (r) => r.outcome === 'ok')
  // Lời gọi miễn phí chỉ xác nhận được KHOÁ. Hết số dư hay thiếu quyền dùng model vẫn liệt kê được
  // model, nên hai loại đó chỉ hết khi có lượt thật chạy được.
  for (const reason of ['credit', 'permission', 'key'] as const) {
    if (reason === 'key' && input.probe === 'valid') continue
    if (lastAt(rows, (r) => r.outcome === reason) > lastOk) return { state: 'bad', reason }
  }

  const since = input.now.getTime() - ERROR_RATE_WINDOW_MS
  const recent = rows.filter((r) => r.lastAt.getTime() >= since)
  const errors = recent.filter((r) => r.outcome === 'error')
  const failed = errors.reduce((sum, r) => sum + r.calls, 0)
  const ok = recent.reduce((sum, r) => (r.outcome === 'ok' ? sum + r.calls : sum), 0)
  const buckets = errors.map((r) => r.bucket.getTime())
  if (
    failed + ok >= ERROR_RATE_MIN_CALLS &&
    failed / (failed + ok) >= ERROR_RATE_THRESHOLD &&
    Math.max(...buckets) - Math.min(...buckets) >= ERROR_RATE_MIN_SPAN_MS
  )
    return { state: 'bad', reason: 'high_error_rate' }

  if (ok > 0) return { state: 'ok' }
  const keyProblem = input.openReason === 'key' || input.openReason === 'missing_key'
  return keyProblem && input.probe === 'valid' ? { state: 'ok' } : { state: 'unknown' }
}

/** Mọi nhà cung cấp đã cấu hình đều hỏng ≥ 2 lần kể từ lượt chạy được gần nhất của BẤT KỲ bên nào. */
export function assessAllAi(input: {
  configured: HealthProvider[]
  rows: OutcomeRow[]
  now: Date
}): Assessment {
  if (input.configured.length === 0) return { state: 'bad', reason: 'no_provider' }
  const lastOk = lastAt(input.rows, (r) => r.outcome === 'ok')
  const failuresOf = (provider: HealthProvider) =>
    input.rows
      .filter((r) => r.provider === provider && r.outcome !== 'ok' && r.lastAt.getTime() > lastOk)
      .reduce((sum, r) => sum + r.calls, 0)
  if (input.configured.every((provider) => failuresOf(provider) >= 2))
    return { state: 'bad', reason: 'all_failing' }
  return lastOk >= input.now.getTime() - HOUR ? { state: 'ok' } : { state: 'unknown' }
}

export function assessBudget(spentUsd: number, budgetUsd: number | null): Assessment {
  if (budgetUsd === null) return { state: 'unknown' }
  return spentUsd >= budgetUsd ? { state: 'bad', reason: 'over_budget' } : { state: 'ok' }
}

export type BackupProbe =
  { kind: 'listed'; newest: Date | null } | { kind: 'missing_config' } | { kind: 'error' }

export function assessBackup(input: {
  probe: BackupProbe
  maxAgeHours: number
  lastGoodAt: Date | null
  now: Date
}): Assessment {
  const { probe, now, lastGoodAt } = input
  if (probe.kind === 'missing_config') return { state: 'bad', reason: 'uncheckable_config' }
  if (probe.kind === 'error')
    return lastGoodAt && now.getTime() - lastGoodAt.getTime() < BACKUP_CHECK_GRACE_MS
      ? { state: 'unknown' }
      : { state: 'bad', reason: 'uncheckable_error' }
  if (!probe.newest) return { state: 'bad', reason: 'none' }
  return now.getTime() - probe.newest.getTime() > input.maxAgeHours * HOUR
    ? { state: 'bad', reason: 'stale' }
    : { state: 'ok' }
}

// ── Mở / đóng sự cố ──────────────────────────────────────────────────────────

export function nextIncident(
  kind: IncidentKind,
  previous: Incident | undefined,
  assessment: Assessment,
  now: Date,
): Incident {
  const row: Incident = {
    ...(previous ?? {
      kind,
      isOpen: false,
      reason: null,
      openedAt: null,
      lastBadAt: null,
      lastGoodAt: null,
      resolvedAt: null,
      lastNotifiedAt: null,
      notifiedReason: null,
      resolvedNotifiedAt: null,
    }),
    lastCheckedAt: now,
  }
  if (assessment.state === 'unknown') return row
  if (assessment.state === 'ok') {
    row.lastGoodAt = now
    if (row.isOpen && now.getTime() - (row.lastBadAt?.getTime() ?? 0) >= RECOVERY_HOLD_MS) {
      row.isOpen = false
      row.resolvedAt = now
    }
    return row
  }
  row.lastBadAt = now
  row.reason = assessment.reason
  if (row.isOpen) return row
  row.isOpen = true
  // Thư hồi phục của lần trước chưa đi được thì người nhận vẫn tưởng sự cố đang mở: coi là một sự cố
  // nối tiếp, giữ mốc cũ. Ngược lại là sự cố mới, phải báo từ đầu.
  const previousStillOpenForOwner = row.resolvedAt && !row.resolvedNotifiedAt && row.lastNotifiedAt
  row.resolvedAt = null
  row.resolvedNotifiedAt = null
  if (previousStillOpenForOwner) return row
  row.openedAt = now
  row.lastNotifiedAt = null
  row.notifiedReason = null
  return row
}

// ── Thư nào tới hạn ──────────────────────────────────────────────────────────

export type NoticeType = 'start' | 'reminder' | 'resolved'
export interface Notice {
  type: NoticeType
  incident: Incident
}

// Lý do đổi sang nhóm này thì chủ dự án phải làm việc KHÁC với thư trước, nên báo lại.
const NEEDS_NEW_ACTION = new Set<IncidentReason>(['key', 'permission', 'credit', 'stale', 'none'])

export function dueNotice(incident: Incident, now: Date): Notice | null {
  if (!incident.isOpen)
    return incident.resolvedAt && !incident.resolvedNotifiedAt
      ? { type: 'resolved', incident }
      : null
  if (!incident.lastNotifiedAt) return { type: 'start', incident }
  const sinceLast = now.getTime() - incident.lastNotifiedAt.getTime()
  if (sinceLast >= REMINDER_INTERVAL_MS) return { type: 'reminder', incident }
  const changed =
    incident.reason !== incident.notifiedReason &&
    incident.reason !== null &&
    NEEDS_NEW_ACTION.has(incident.reason)
  return changed && sinceLast >= REASON_CHANGE_MIN_GAP_MS ? { type: 'start', incident } : null
}

export function markNotified(notice: Notice, now: Date): Incident {
  return notice.type === 'resolved'
    ? { ...notice.incident, resolvedNotifiedAt: now }
    : { ...notice.incident, lastNotifiedAt: now, notifiedReason: notice.incident.reason }
}

// ── Lời ──────────────────────────────────────────────────────────────────────
// Lời viết sẵn theo mã lý do. Không ghép thông báo lỗi của nhà cung cấp, khoá hay dữ liệu người dùng.

export const INCIDENT_TITLES: Record<IncidentKind, string> = {
  primary_ai: 'AI chính (Claude)',
  all_ai: 'Toàn bộ AI',
  ai_budget: 'Chi phí AI trong ngày',
  backup: 'Bản sao lưu cơ sở dữ liệu',
}

export const REASON_TEXT: Record<IncidentReason, { problem: string; action: string }> = {
  missing_key: {
    problem: 'Máy chủ không có khoá AI chính. Người dùng đang được trả lời bằng AI dự phòng.',
    action: 'Điền ANTHROPIC_API_KEY trong .env trên máy chủ rồi nạp lại ứng dụng.',
  },
  key: {
    problem: 'Khoá AI chính bị từ chối. Người dùng đang được trả lời bằng AI dự phòng (nếu còn).',
    action: 'Tạo khoá mới ở trang quản lý Anthropic, thay ANTHROPIC_API_KEY rồi nạp lại ứng dụng.',
  },
  permission: {
    problem: 'Khoá AI chính không có quyền gọi. Người dùng đang được trả lời bằng AI dự phòng.',
    action: 'Kiểm quyền của khoá và model được phép dùng ở trang quản lý Anthropic.',
  },
  credit: {
    problem: 'AI chính từ chối vì hết số dư hoặc chạm trần chi tiêu.',
    action: 'Nạp thêm số dư hoặc nâng trần chi tiêu ở trang quản lý Anthropic.',
  },
  high_error_rate: {
    problem: 'Ít nhất một nửa số lượt gọi AI chính bị lỗi trong một giờ qua.',
    action: 'Xem trang trạng thái của Anthropic và nhật ký ứng dụng (pm2 logs dhcb).',
  },
  all_failing: {
    problem: 'AI chính và mọi AI dự phòng đều đang lỗi. Người dùng không nhận được câu trả lời.',
    action: 'Vào /admin-s bấm "Kiểm tra thủ công" để biết bên nào hỏng, rồi kiểm khoá và số dư.',
  },
  no_provider: {
    problem: 'Máy chủ không có khoá của AI nào. Mọi tính năng AI đều không chạy.',
    action: 'Kiểm lại .env trên máy chủ rồi nạp lại ứng dụng.',
  },
  over_budget: {
    problem:
      'Chi phí AI hôm nay đã vượt ngưỡng AI_DAILY_BUDGET_USD. Ứng dụng vẫn chạy bình thường.',
    action: 'Vào /admin-s xem mục chi phí. Ngưỡng thấp quá thì nâng AI_DAILY_BUDGET_USD.',
  },
  stale: {
    problem: 'Bản sao lưu mới nhất trên R2 đã quá cũ. Lịch sao lưu có thể đã dừng.',
    action: 'Kiểm lịch cron sao lưu và nhật ký sao lưu trên máy chủ, rồi chạy tay một lần.',
  },
  none: {
    problem: 'Không thấy bản sao lưu cơ sở dữ liệu nào trên R2.',
    action: 'Kiểm lịch cron sao lưu trên máy chủ và đúng bucket sao lưu, rồi chạy tay một lần.',
  },
  uncheckable_config: {
    problem: 'KHÔNG KIỂM ĐƯỢC bản sao lưu: ứng dụng thiếu cấu hình đọc bucket sao lưu.',
    action:
      'Điền R2_BACKUP_BUCKET cùng ba biến R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY trong .env trên máy chủ rồi nạp lại ứng dụng.',
  },
  uncheckable_error: {
    problem: 'KHÔNG KIỂM ĐƯỢC bản sao lưu: R2 không cho đọc danh sách hoặc không phản hồi.',
    action: 'Kiểm khoá R2 có quyền đọc bucket sao lưu và tên bucket còn đúng.',
  },
}

const NOTICE_LABEL: Record<NoticeType, string> = {
  start: 'SỰ CỐ',
  reminder: 'VẪN CÒN SỰ CỐ',
  resolved: 'ĐÃ HỒI PHỤC',
}

function vnTime(date: Date | null): string {
  if (!date) return 'không rõ'
  return date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

/** Gộp mọi thông báo tới hạn của MỘT lượt kiểm vào một thư. */
export function composeMail(
  notices: Notice[],
  adminUrl: string,
): { subject: string; text: string } {
  const first = notices[0]
  const subject =
    notices.length === 1 && first
      ? `[DHCB] ${NOTICE_LABEL[first.type]}: ${INCIDENT_TITLES[first.incident.kind]}`
      : `[DHCB] ${notices.length} thông báo vận hành`
  const blocks = notices.map(({ type, incident }) => {
    const heading = `${NOTICE_LABEL[type]}: ${INCIDENT_TITLES[incident.kind]}`
    if (type === 'resolved')
      return [
        heading,
        `Phát hiện lúc ${vnTime(incident.openedAt)}, hết lúc ${vnTime(incident.resolvedAt)}.`,
      ].join('\n')
    const text = incident.reason ? REASON_TEXT[incident.reason] : null
    return [
      heading,
      text?.problem ?? '',
      `Phát hiện lúc ${vnTime(incident.openedAt)} (giờ Việt Nam).`,
      `Việc cần làm: ${text?.action ?? ''}`,
    ].join('\n')
  })
  return {
    subject,
    text: [
      ...blocks,
      `Xem trạng thái: ${adminUrl}`,
      'Thư tự động. Sự cố còn mở thì nhắc lại mỗi 24 giờ, hết thì có một thư báo hồi phục.',
    ].join('\n\n'),
  }
}
