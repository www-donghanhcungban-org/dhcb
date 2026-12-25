// api/_lib/opsAlertRules.ts — Luật THUẦN của cảnh báo sự cố: đọc số liệu → xấu/tốt/chưa biết, rồi mở
// hoặc đóng sự cố và quyết có thư nào phải gửi. Không chạm CSDL, mạng hay đồng hồ, để test được hết.
// Phần chạy (khoá, đọc số liệu, gửi thư) ở opsAlerts.ts.
// Đặc tả: docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md

import type { CallOutcome, HealthProvider, HealthTier } from '@dhcb/core-ai/providerHealth'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Khoảng dữ liệu lượt gọi AI được đọc để xét: bằng thời gian giữ số đếm, để lưu lượng thưa vẫn thấy. */
export const OUTCOME_LOOKBACK_MS = 7 * 24 * HOUR
/** Tỉ lệ lỗi tính trên khoảng này. */
export const ERROR_RATE_WINDOW_MS = HOUR
const ERROR_RATE_MIN_CALLS = 5
const ERROR_RATE_THRESHOLD = 0.5
/** Lỗi phải trải ra ít nhất ngần này mới là "kéo dài", không phải một đợt chớp nhoáng. */
const SUSTAINED_MS = 10 * MINUTE
/** Hỏng liền, không lượt nào được: đủ từng này lượt trải từng này phút là báo, dù cách nhau bao lâu. */
const STREAK_MIN_CALLS = 5
const STREAK_MIN_SPAN_MS = 30 * MINUTE
/** Rớt mạng/quá tải coi như đã hết khi yên ngần này VÀ lời gọi kiểm miễn phí tới được AI chính. */
const TRANSIENT_CLEAR_MS = 2 * HOUR
/**
 * Phải yên ít nhất ngần này sau lần xấu gần nhất mới coi là hồi phục. Tái phát trong 24 giờ thì lần sau
 * phải yên lâu hơn một bậc, để nguồn chập chờn không sinh hàng chục thư mỗi ngày.
 */
const RECOVERY_HOLDS_MS = [30 * MINUTE, 2 * HOUR, 8 * HOUR, 24 * HOUR] as const
const REPEAT_WINDOW_MS = 24 * HOUR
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

/**
 * `unknown` = không có dữ liệu mới: giữ nguyên trạng thái, KHÔNG được coi là hồi phục.
 * `disabled` = chủ dự án đã tắt loại cảnh báo này: đóng ngay, không gửi thư.
 */
export type Assessment =
  | { state: 'bad'; reason: IncidentReason }
  | { state: 'ok' }
  | { state: 'unknown' }
  | { state: 'disabled' }

export interface OutcomeRow {
  provider: HealthProvider
  tier: HealthTier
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
  /** Lý do đã báo kể từ thư bắt đầu/nhắc gần nhất. */
  notifiedReasons: IncidentReason[]
  resolvedNotifiedAt: Date | null
  /** Số lần tái phát liên tiếp trong 24 giờ sau hồi phục. */
  repeats: number
}

// ── Đánh giá ─────────────────────────────────────────────────────────────────

function lastAt(rows: OutcomeRow[], match: (row: OutcomeRow) => boolean): number {
  return rows.reduce((max, r) => (match(r) ? Math.max(max, r.lastAt.getTime()) : max), 0)
}

/**
 * Bỏ các lượt hỏng trước lần đóng sự cố gần nhất: đã kết luận xong, không được mở lại chỉ vì chúng. Nhưng
 * sự cố đóng nhờ lời gọi kiểm mà nhóm đó lại hỏng tiếp thì chuỗi hỏng chưa hề đứt: tính cả lượt cũ.
 */
export function withoutSettledFailures(
  rows: OutcomeRow[],
  incident: Incident | undefined,
): OutcomeRow[] {
  const settled = incident?.resolvedAt?.getTime() ?? 0
  const group = (r: OutcomeRow) => `${r.provider}|${r.tier}`
  const isNew = (r: OutcomeRow) => r.lastAt.getTime() > settled
  const failingAgain = new Set(rows.filter((r) => isFault(r.outcome) && isNew(r)).map(group))
  return rows.filter(
    (r) => r.outcome === 'ok' || isNew(r) || (isFault(r.outcome) && failingAgain.has(group(r))),
  )
}

/** Các lượt hỏng SAU lượt chạy được gần nhất (`lastOk`) trong `rows`. */
interface Streak {
  calls: number
  spanMs: number
  lastAt: number
  outcomes: Set<CallOutcome>
}

function failureStreak(rows: OutcomeRow[], lastOk: number): Streak {
  const failures = rows.filter((r) => r.outcome !== 'ok' && r.lastAt.getTime() > lastOk)
  const times = failures.map((r) => r.lastAt.getTime())
  const last = Math.max(0, ...times)
  return {
    calls: failures.reduce((sum, r) => sum + r.calls, 0),
    spanMs: last - Math.min(last, ...times),
    lastAt: last,
    outcomes: new Set(failures.map((r) => r.outcome)),
  }
}

export type KeyProbe = 'valid' | 'key' | 'permission' | 'unknown'

/** Chỉ toàn lỗi mạng/quá tải, đã yên đủ lâu, và lời gọi miễn phí vừa tới được AI chính. */
function clearedByProbe(streak: Streak, probe: KeyProbe, now: Date): boolean {
  return (
    probe === 'valid' &&
    streak.calls > 0 &&
    [...streak.outcomes].every((o) => o === 'transient') &&
    now.getTime() - streak.lastAt >= TRANSIENT_CLEAR_MS
  )
}

/** Tỉ lệ lỗi cao trong một giờ qua, và không phải một đợt chớp nhoáng. */
function highErrorRate(rows: OutcomeRow[], now: Date): boolean {
  const since = now.getTime() - ERROR_RATE_WINDOW_MS
  const recent = rows.filter((r) => r.lastAt.getTime() >= since)
  const errors = recent.filter((r) => isFault(r.outcome))
  const failed = errors.reduce((sum, r) => sum + r.calls, 0)
  const ok = recent.reduce((sum, r) => (r.outcome === 'ok' ? sum + r.calls : sum), 0)
  const buckets = errors.map((r) => r.bucket.getTime())
  return (
    failed + ok >= ERROR_RATE_MIN_CALLS &&
    failed / (failed + ok) >= ERROR_RATE_THRESHOLD &&
    Math.max(...buckets) - Math.min(...buckets) >= SUSTAINED_MS
  )
}

const isFault = (outcome: CallOutcome) => outcome === 'error' || outcome === 'transient'
const TIERS: readonly HealthTier[] = ['fast', 'smart', 'offers']

export function assessPrimaryAi(input: {
  configured: boolean
  rows: OutcomeRow[]
  probe: KeyProbe
  openReason: IncidentReason | null
  now: Date
}): Assessment {
  const { probe, openReason, now } = input
  if (!input.configured) return { state: 'bad', reason: 'missing_key' }
  if (probe === 'key') return { state: 'bad', reason: 'key' }

  const rows = input.rows.filter((r) => r.provider === 'anthropic')
  const lastOk = lastAt(rows, (r) => r.outcome === 'ok')
  const recentlyOk = lastOk >= now.getTime() - HOUR && lastOk > 0
  // Một lần 403 lẻ ở lời gọi kiểm không nói lên gì khi lượt thật vừa chạy được.
  if (probe === 'permission' && !recentlyOk) return { state: 'bad', reason: 'permission' }

  // Khoá và số dư là của cả tài khoản: lượt được ở bậc nào cũng chứng minh đã hết. Lời gọi miễn phí chỉ
  // xác nhận được KHOÁ; hết số dư vẫn liệt kê được model, nên chỉ hết khi có lượt thật chạy được.
  if (lastAt(rows, (r) => r.outcome === 'credit') > lastOk)
    return { state: 'bad', reason: 'credit' }

  // Quyền và tên model là của từng bậc: xét riêng, một bậc hỏng là đủ báo.
  const tiers = TIERS.map((tier) => {
    const own = rows.filter((r) => r.tier === tier)
    const ownOk = lastAt(own, (r) => r.outcome === 'ok')
    const faults = failureStreak(
      own.filter((r) => r.outcome === 'ok' || isFault(r.outcome)),
      ownOk,
    )
    return {
      own,
      faults,
      denied: lastAt(own, (r) => r.outcome === 'permission') > ownOk,
      cleared: clearedByProbe(faults, probe, now),
    }
  })
  if (tiers.some((t) => t.denied)) return { state: 'bad', reason: 'permission' }
  if (probe !== 'valid' && lastAt(rows, (r) => r.outcome === 'key') > lastOk)
    return { state: 'bad', reason: 'key' }
  const failing = tiers.some(
    ({ own, faults, cleared }) =>
      highErrorRate(own, now) ||
      (!cleared && faults.calls >= STREAK_MIN_CALLS && faults.spanMs >= STREAK_MIN_SPAN_MS),
  )
  if (failing) return { state: 'bad', reason: 'high_error_rate' }

  if (openReason === 'high_error_rate') {
    // Bậc đã hỏng chưa có lượt nào được thì bậc khác chạy tốt không phải là hồi phục.
    if (tiers.some((t) => t.faults.calls > 0 && !t.cleared)) return { state: 'unknown' }
    if (tiers.some((t) => t.cleared)) return { state: 'ok' }
  }
  if (recentlyOk) return { state: 'ok' }
  const keyProblem = openReason === 'key' || openReason === 'missing_key'
  return keyProblem && probe === 'valid' ? { state: 'ok' } : { state: 'unknown' }
}

/**
 * Mọi nhà cung cấp đã cấu hình đều hỏng ≥ 2 lần kể từ lượt chạy được gần nhất của BẤT KỲ bên nào, và mỗi
 * bên hoặc bị từ chối vì khoá/quyền/số dư, hoặc lỗi kéo dài (vài lần bấm lại lúc rớt mạng thì không tính).
 */
export function assessAllAi(input: {
  configured: HealthProvider[]
  rows: OutcomeRow[]
  probe: KeyProbe
  openReason: IncidentReason | null
  now: Date
}): Assessment {
  const { configured, rows, probe, now } = input
  if (configured.length === 0) return { state: 'bad', reason: 'no_provider' }
  const lastOk = lastAt(rows, (r) => r.outcome === 'ok')
  const streakOf = (provider: HealthProvider) =>
    failureStreak(
      rows.filter((r) => r.provider === provider),
      lastOk,
    )
  // Lời gọi miễn phí chỉ kiểm AI chính, nhưng một bên trả lời được là đủ để không còn "mọi AI hỏng".
  if (configured.includes('anthropic') && clearedByProbe(streakOf('anthropic'), probe, now))
    return { state: 'ok' }
  const down = (s: Streak) =>
    s.calls >= 2 && ([...s.outcomes].some((o) => !isFault(o)) || s.spanMs >= SUSTAINED_MS)
  if (configured.every((provider) => down(streakOf(provider))))
    return { state: 'bad', reason: 'all_failing' }
  if (lastOk >= now.getTime() - HOUR) return { state: 'ok' }
  return input.openReason === 'no_provider' && probe === 'valid'
    ? { state: 'ok' }
    : { state: 'unknown' }
}

/** Không đặt ngưỡng nghĩa là không muốn cảnh báo chi phí, kể cả khi sự cố chi phí đang mở. */
export function assessBudget(spentUsd: number, budgetUsd: number | null): Assessment {
  if (budgetUsd === null) return { state: 'disabled' }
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
      notifiedReasons: [],
      resolvedNotifiedAt: null,
      repeats: 0,
    }),
    lastCheckedAt: now,
  }
  if (assessment.state === 'unknown') return row
  if (assessment.state === 'disabled') {
    if (row.isOpen) row.resolvedAt = now
    row.isOpen = false
    if (row.resolvedAt) row.resolvedNotifiedAt ??= now
    return row
  }
  if (assessment.state === 'ok') {
    row.lastGoodAt = now
    const hold = RECOVERY_HOLDS_MS[row.repeats] ?? RECOVERY_HOLDS_MS[0]
    if (row.isOpen && now.getTime() - (row.lastBadAt?.getTime() ?? 0) >= hold) {
      row.isOpen = false
      row.resolvedAt = now
    }
    return row
  }
  row.lastBadAt = now
  row.reason = assessment.reason
  if (row.isOpen) return row
  row.isOpen = true
  row.repeats =
    row.resolvedAt && now.getTime() - row.resolvedAt.getTime() < REPEAT_WINDOW_MS
      ? Math.min(row.repeats + 1, RECOVERY_HOLDS_MS.length - 1)
      : 0
  // Thư hồi phục của lần trước chưa đi được thì người nhận vẫn tưởng sự cố đang mở: coi là một sự cố
  // nối tiếp, giữ mốc cũ. Ngược lại là sự cố mới, phải báo từ đầu.
  const previousStillOpenForOwner = row.resolvedAt && !row.resolvedNotifiedAt && row.lastNotifiedAt
  row.resolvedAt = null
  row.resolvedNotifiedAt = null
  if (previousStillOpenForOwner) return row
  row.openedAt = now
  row.lastNotifiedAt = null
  row.notifiedReasons = []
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

/** Lần kiểm gần nhất đã tốt, chỉ đang chờ đủ yên để đóng: nói "vẫn còn sự cố" là sai. */
export function isSettling(incident: Incident): boolean {
  return (
    incident.isOpen && (incident.lastGoodAt?.getTime() ?? 0) > (incident.lastBadAt?.getTime() ?? 0)
  )
}

export function dueNotice(incident: Incident, now: Date): Notice | null {
  if (!incident.isOpen)
    return incident.resolvedAt && !incident.resolvedNotifiedAt
      ? { type: 'resolved', incident }
      : null
  if (!incident.lastNotifiedAt) return { type: 'start', incident }
  const sinceLast = now.getTime() - incident.lastNotifiedAt.getTime()
  if (sinceLast >= REMINDER_INTERVAL_MS && !isSettling(incident))
    return { type: 'reminder', incident }
  const changed =
    incident.reason !== null &&
    !incident.notifiedReasons.includes(incident.reason) &&
    NEEDS_NEW_ACTION.has(incident.reason)
  return changed && sinceLast >= REASON_CHANGE_MIN_GAP_MS ? { type: 'start', incident } : null
}

export function markNotified(notice: Notice, now: Date): Incident {
  const { type, incident } = notice
  if (type === 'resolved') return { ...incident, resolvedNotifiedAt: now }
  // Thư nhắc mở lại quyền báo cho mọi lý do; thư báo đổi lý do thì cộng thêm vào danh sách đã báo.
  const already = type === 'reminder' ? [] : incident.notifiedReasons
  return {
    ...incident,
    lastNotifiedAt: now,
    notifiedReasons: incident.reason ? [...already, incident.reason] : already,
  }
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
    problem:
      'AI chính lỗi kéo dài ở ít nhất một nhóm tính năng (trò chuyện, Bạn Đồng Hành và chấm bài, hoặc mục Ưu đãi). Nhóm đó đang dùng AI dự phòng hoặc không chạy.',
    action:
      'Xem trang trạng thái của Anthropic, tên model trong ANTHROPIC_FAST_MODEL và ANTHROPIC_SMART_MODEL (nếu có đặt), rồi nhật ký ứng dụng (pm2 logs dhcb).',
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
