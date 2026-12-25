// api/_lib/opsAlertRules.ts — Luật THUẦN của cảnh báo sự cố: đọc số liệu → xấu/tốt/chưa biết, rồi mở
// hoặc đóng sự cố và quyết có thư nào phải gửi. Không chạm CSDL, mạng hay đồng hồ, để test được hết.
// Phần chạy (khoá, đọc số liệu, gửi thư) ở opsAlerts.ts.
// Đặc tả: docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md

import type { CallOutcome, HealthProvider, HealthTier } from '@dhcb/core-ai/providerHealth'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Khoảng dữ liệu lượt gọi AI được xét, bằng thời gian giữ số đếm. */
export const OUTCOME_LOOKBACK_MS = 7 * 24 * HOUR
/** Hỏng thật, không phải chớp nhoáng: đủ từng này lượt lỗi, trải từng này phút. */
const FAILING_MIN_CALLS = 5
const FAILING_MIN_SPAN_MS = 30 * MINUTE
/** Có lượt được xen giữa thì xét tỉ lệ lỗi trong khoảng này. */
const ERROR_RATE_WINDOW_MS = HOUR
const ERROR_RATE_THRESHOLD = 0.5
/** "Mọi AI hỏng" nặng hơn nên báo sớm hơn: mỗi bên chỉ cần các lượt lỗi trải từng này phút. */
const ALL_FAILING_MIN_SPAN_MS = 10 * MINUTE
/**
 * Phải yên ít nhất ngần này sau lần xấu gần nhất mới coi là hồi phục. Tái phát trong 24 giờ thì lần sau
 * phải yên lâu hơn một bậc, để nguồn chập chờn không sinh hàng chục thư mỗi ngày.
 */
const RECOVERY_HOLDS_MS = [30 * MINUTE, 2 * HOUR, 8 * HOUR, 24 * HOUR] as const
const REPEAT_WINDOW_MS = 24 * HOUR
export const REMINDER_INTERVAL_MS = 24 * HOUR
/** Sự cố đang mở mà đổi lý do hoặc thêm nhóm hỏng thì báo lại, cách thư trước ít nhất ngần này… */
const CHANGE_MIN_GAP_MS = HOUR
/** …và chỉ khi giữa hai thư nhắc chưa có tới từng này thư. */
const MAX_MAILS_BETWEEN_REMINDERS = 3
/** Đọc danh sách bản sao lỗi tạm thời: chỉ báo "không kiểm được" khi lần đọc được gần nhất đã cũ hơn. */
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
 * `unknown` = chưa có bằng chứng mới: giữ nguyên trạng thái, KHÔNG được coi là hồi phục.
 * `disabled` = chủ dự án đã tắt loại cảnh báo này: đóng ngay, không gửi thư.
 * `at` = giờ của lượt lỗi cuối; bỏ trống khi chính lượt kiểm này thấy lỗi.
 */
export type Assessment =
  | { state: 'bad'; reason: IncidentReason; at?: Date; tiers?: HealthTier[] }
  | { state: 'ok'; at?: Date }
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
  /** Các nhóm model đã gây sự cố và chưa hồi phục (chỉ loại `primary_ai`). */
  tiers: HealthTier[]
  openedAt: Date | null
  /** Giờ của lượt lỗi cuối khi còn hỏng, không phải giờ kiểm. */
  lastBadAt: Date | null
  /** Lần kiểm tốt gần nhất; về null khi thấy lỗi trở lại. */
  lastGoodAt: Date | null
  lastCheckedAt: Date
  resolvedAt: Date | null
  lastNotifiedAt: Date | null
  /** Mỗi thư đã gửi từ lần nhắc gần nhất (hoặc từ đầu) là một phần tử: nội dung đã báo, xem noticeKeys. */
  notified: string[]
  resolvedNotifiedAt: Date | null
  /** Số lần tái phát liên tiếp trong 24 giờ sau hồi phục. */
  repeats: number
}

// ── Đánh giá ─────────────────────────────────────────────────────────────────

function lastAt(rows: OutcomeRow[]): number {
  return rows.reduce((max, r) => Math.max(max, r.lastAt.getTime()), 0)
}
const isOk = (r: OutcomeRow) => r.outcome === 'ok'
const countOf = (rows: OutcomeRow[]) => rows.reduce((sum, r) => sum + r.calls, 0)

/** Lượt lỗi đầu và cuối cách nhau bao lâu. */
function spanOf(faults: OutcomeRow[]): number {
  return lastAt(faults) - Math.min(...faults.map((r) => r.lastAt.getTime()))
}

/** Hỏng kéo dài: đủ lượt lỗi và đủ trải. */
const sustained = (faults: OutcomeRow[]) =>
  countOf(faults) >= FAILING_MIN_CALLS && spanOf(faults) >= FAILING_MIN_SPAN_MS

interface CallState {
  failing: boolean
  /** Có lượt chạy được sau lượt lỗi cuối, và lượt đó xoá được lỗi này (xem callState). */
  cleared: boolean
  /** Đã xoá lỗi cuối, và một giờ qua không còn lỗi quá nửa. */
  recovered: boolean
  lastFaultAt: number
  /** Loại của lượt lỗi cuối. */
  lastFault: CallOutcome | undefined
}

/** Khoá và số dư dùng chung cho cả tài khoản, không riêng nhóm model nào. */
const isAccountFault = (r: OutcomeRow) => r.outcome === 'key' || r.outcome === 'credit'

/**
 * Luật hỏng / chạy lại được dùng chung cho một nhóm model và cho cả một nhà cung cấp. Lượt chạy được trong
 * `rows` xoá mọi lỗi trước nó. Lỗi chung của tài khoản còn được xoá bởi lượt chạy được ở nhóm khác
 * (`accountOkAt`: giờ lượt gần nhất).
 */
function callState(rows: OutcomeRow[], accountOkAt: number, now: Date): CallState {
  const ownOkAt = lastAt(rows.filter(isOk))
  const faults = rows.filter((r) => !isOk(r))
  const clearedAt = (r: OutcomeRow) =>
    isAccountFault(r) ? Math.max(accountOkAt, ownOkAt) : ownOkAt
  const standing = faults
    .filter((r) => r.lastAt.getTime() > clearedAt(r))
    // Khung 5 phút có cả lượt được thì không biết bao nhiêu lượt lỗi xảy ra sau đó: chỉ chắc được một.
    .map((r) => (r.bucket.getTime() >= clearedAt(r) ? r : { ...r, calls: 1 }))

  const recent = rows.filter((r) => r.lastAt.getTime() >= now.getTime() - ERROR_RATE_WINDOW_MS)
  const recentFaults = recent.filter((r) => !isOk(r))
  const highRate =
    recent.length > 0 && countOf(recentFaults) / countOf(recent) >= ERROR_RATE_THRESHOLD

  const lastFaultAt = lastAt(faults)
  const lastFault = faults.find((r) => r.lastAt.getTime() === lastFaultAt)
  const cleared = (lastFault ? clearedAt(lastFault) : ownOkAt) > lastFaultAt
  return {
    failing: (highRate && sustained(recentFaults)) || sustained(standing),
    cleared,
    recovered: cleared && !highRate,
    lastFaultAt,
    lastFault: lastFault?.outcome,
  }
}

const REAL_TIERS: readonly HealthTier[] = ['fast', 'smart', 'offers']

/**
 * Mỗi nhóm model có một trạng thái riêng, chỉ tính từ lượt gọi đã xảy ra. Lời gọi kiểm khoá miễn phí là
 * trạng thái của khoá chung (`probe`): nó không xoá được lỗi của lượt thật, còn lượt thật chạy được thì
 * chứng minh khoá tốt. Chỉ nhóm đã gây sự cố (`openTiers`) mới giữ sự cố mở.
 */
export function assessPrimaryAi(input: {
  configured: boolean
  rows: OutcomeRow[]
  openTiers: HealthTier[]
  now: Date
}): Assessment {
  const { configured, openTiers, now } = input
  const rows = input.rows.filter((r) => r.provider === 'anthropic')
  const realOkAt = lastAt(rows.filter((r) => isOk(r) && r.tier !== 'probe'))
  const probeOkAt = lastAt(rows.filter((r) => isOk(r) && r.tier === 'probe'))
  const stateOf = (tier: HealthTier) => {
    const own = rows.filter((r) => r.tier === tier || (tier === 'probe' && isOk(r)))
    return { tier, ...callState(own, realOkAt, now) }
  }
  const real = REAL_TIERS.map(stateOf)
  const probe = stateOf('probe')
  // Lượt thật và lời gọi kiểm cùng bị từ chối khoá, từ đó chưa lần nào được: đủ chắc để báo ngay. Đây là
  // lỗi của khoá chung, nên không ghi tội cho nhóm vừa gặp nó.
  const rejected = (t: CallState) => t.lastFault === 'key' && !t.cleared
  const keyRejected = rejected(probe) && real.some((t) => rejected(t) && t.lastFaultAt > probeOkAt)

  const all = [...real, probe]
  const failing = all.filter((t) => t.failing || (t === probe && (keyRejected || !configured)))
  const waiting = all.filter(
    (t) => openTiers.includes(t.tier) && !failing.includes(t) && !t.recovered,
  )
  if (failing.length > 0) {
    const latest = failing.reduce((a, b) => (b.lastFaultAt > a.lastFaultAt ? b : a))
    return {
      state: 'bad',
      reason: configured ? reasonOf(latest.lastFault) : 'missing_key',
      at: configured ? new Date(latest.lastFaultAt) : now,
      tiers: [...failing, ...waiting].map((t) => t.tier),
    }
  }
  if (openTiers.length === 0) return { state: 'ok' }
  if (waiting.length > 0) return { state: 'unknown' }
  const last = Math.max(...all.filter((t) => openTiers.includes(t.tier)).map((t) => t.lastFaultAt))
  return { state: 'ok', at: new Date(last) }
}

function reasonOf(outcome: CallOutcome | undefined): IncidentReason {
  return outcome === 'key' || outcome === 'permission' || outcome === 'credit'
    ? outcome
    : 'high_error_rate'
}

/**
 * Hỏng: kể từ lượt chạy được gần nhất của BẤT KỲ bên nào, mọi bên đã cấu hình đều có các lượt lỗi trải ra
 * đủ lâu. Hết: ít nhất một bên đã chạy lại được, theo đúng luật của AI chính (callState).
 * Chỉ tính lượt có người dùng chờ: không tính lời gọi kiểm khoá và mục Ưu đãi chạy nền.
 */
export function assessAllAi(input: {
  configured: HealthProvider[]
  rows: OutcomeRow[]
  /** Giờ lượt lỗi cuối của sự cố đang mở; null = không có sự cố đang mở. */
  openLastBadAt: Date | null
  now: Date
}): Assessment {
  if (input.configured.length === 0) return { state: 'bad', reason: 'no_provider' }
  const rows = input.rows.filter((r) => r.tier !== 'probe' && r.tier !== 'offers')
  const lastOk = lastAt(rows.filter(isOk))
  const faults = rows.filter((r) => !isOk(r) && r.lastAt.getTime() > lastOk)
  const down = input.configured.every(
    (provider) => spanOf(faults.filter((r) => r.provider === provider)) >= ALL_FAILING_MIN_SPAN_MS,
  )
  if (down) return { state: 'bad', reason: 'all_failing', at: new Date(lastAt(faults)) }
  const since = input.openLastBadAt?.getTime() ?? 0
  const recovered = input.configured
    .map((provider) => rows.filter((r) => r.provider === provider))
    .filter((own) => lastAt(own.filter(isOk)) > since && callState(own, 0, input.now).recovered)
  if (recovered.length === 0) return { state: 'unknown' }
  // Bên vẫn còn chết không tính vào giờ lỗi cuối: từ lúc bên kia chạy lại, "toàn bộ AI" đã hết hỏng.
  const lastFaultAt = lastAt(recovered.flat().filter((r) => !isOk(r)))
  return { state: 'ok', at: new Date(Math.max(since, lastFaultAt)) }
}

/** Không đặt ngưỡng nghĩa là không muốn cảnh báo chi phí, kể cả khi sự cố chi phí đang mở. */
export function assessBudget(spentUsd: number, budgetUsd: number | null): Assessment {
  if (budgetUsd === null) return { state: 'disabled' }
  return spentUsd >= budgetUsd ? { state: 'bad', reason: 'over_budget' } : { state: 'ok' }
}

export type BackupProbe =
  { kind: 'listed'; newest: Date | null } | { kind: 'missing_config' } | { kind: 'error' }

/** Lần kiểm gần nhất không bị lỗi đọc, kể cả khi thấy bản sao cũ. 0 = chưa có. */
function lastBackupReadAt({ isOpen, reason, lastGoodAt, lastBadAt }: Incident): number {
  const read = lastGoodAt ?? (isOpen && reason !== 'uncheckable_error' ? lastBadAt : null)
  return read?.getTime() ?? 0
}

export function assessBackup(input: {
  probe: BackupProbe
  maxAgeHours: number
  previous: Incident | undefined
  now: Date
}): Assessment {
  const { probe, now, previous } = input
  if (probe.kind === 'missing_config') return { state: 'bad', reason: 'uncheckable_config' }
  if (probe.kind === 'error') {
    const readAt = previous ? lastBackupReadAt(previous) : 0
    // Một lượt lỗi lẻ không nói lên gì, kể cả ở lần kiểm đầu tiên: lượt ngay trước cũng phải lỗi.
    const failedBefore = previous !== undefined && previous.lastCheckedAt.getTime() > readAt
    return failedBefore && now.getTime() - readAt >= BACKUP_CHECK_GRACE_MS
      ? { state: 'bad', reason: 'uncheckable_error' }
      : { state: 'unknown' }
  }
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
      tiers: [],
      openedAt: null,
      lastBadAt: null,
      lastGoodAt: null,
      resolvedAt: null,
      lastNotifiedAt: null,
      notified: [],
      resolvedNotifiedAt: null,
      repeats: 0,
    }),
    lastCheckedAt: now,
  }
  const closeQuietly = () => {
    if (row.isOpen) row.resolvedAt = now
    row.isOpen = false
    if (row.resolvedAt) row.resolvedNotifiedAt ??= now
    return row
  }
  if (assessment.state === 'disabled') return closeQuietly()
  if (assessment.state === 'unknown')
    // Quá thời gian giữ số đếm mà không ai dùng nhóm đó: không còn bằng chứng là hỏng hay tốt.
    return row.isOpen && now.getTime() - (row.lastBadAt?.getTime() ?? 0) > OUTCOME_LOOKBACK_MS
      ? closeQuietly()
      : row
  if (assessment.state === 'ok') {
    row.lastGoodAt = now
    const hold = RECOVERY_HOLDS_MS[row.repeats] ?? RECOVERY_HOLDS_MS[0]
    if (row.isOpen && now.getTime() - (row.lastBadAt?.getTime() ?? 0) >= hold) {
      row.isOpen = false
      row.resolvedAt = now
      row.lastBadAt = assessment.at ?? row.lastBadAt
    }
    return row
  }
  const at = assessment.at ?? now
  // Lượt lỗi trước lần đóng gần nhất đã kết luận xong, không mở lại chỉ vì chúng.
  if (!row.isOpen && row.resolvedAt && at <= row.resolvedAt) return row
  if (!row.isOpen || !row.lastBadAt || at > row.lastBadAt) row.lastBadAt = at
  row.lastGoodAt = null
  row.reason = assessment.reason
  row.tiers = assessment.tiers ?? []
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
  // Tái phát thì giữ danh sách cũ, để trần số thư tính chung cho cả chuỗi tái phát.
  if (row.repeats === 0) row.notified = []
  return row
}

// ── Thư nào tới hạn ──────────────────────────────────────────────────────────

export type NoticeType = 'start' | 'reminder' | 'resolved'
export interface Notice {
  type: NoticeType
  incident: Incident
}

/** Lần kiểm gần nhất đã tốt, chỉ đang chờ đủ yên để đóng: nói "đang có sự cố" là sai. */
export function isSettling(incident: Incident): boolean {
  return incident.isOpen && incident.lastGoodAt !== null
}

/** Những điều cần báo. Quyền và lỗi khác thuộc từng nhóm model, nên thêm nhóm hỏng là tin mới. */
function noticeKeys({ reason, tiers }: Incident): string[] {
  if (!reason) return []
  const perTier = reason === 'permission' || reason === 'high_error_rate'
  return perTier ? tiers.filter((t) => t !== 'probe').map((t) => `${reason}:${t}`) : [reason]
}

export function dueNotice(incident: Incident): Notice | null {
  const { lastNotifiedAt, lastBadAt, notified } = incident
  if (!incident.isOpen)
    return incident.resolvedAt && !incident.resolvedNotifiedAt
      ? { type: 'resolved', incident }
      : null
  if (isSettling(incident)) return null
  if (!lastNotifiedAt) return { type: 'start', incident }
  // Tính tới LƯỢT LỖI CUỐI, không tới bây giờ: không có lỗi mới (thường là không ai dùng) thì không nhắc.
  const sinceLast = (lastBadAt?.getTime() ?? 0) - lastNotifiedAt.getTime()
  if (sinceLast >= REMINDER_INTERVAL_MS) return { type: 'reminder', incident }
  const told = new Set(notified.flatMap((entry) => entry.split(',')))
  return sinceLast >= CHANGE_MIN_GAP_MS &&
    notified.length < MAX_MAILS_BETWEEN_REMINDERS &&
    noticeKeys(incident).some((key) => !told.has(key))
    ? { type: 'start', incident }
    : null
}

export function markNotified(notice: Notice, now: Date): Incident {
  const { type, incident } = notice
  if (type === 'resolved') return { ...incident, resolvedNotifiedAt: now }
  const entry = noticeKeys(incident).join(',')
  return {
    ...incident,
    lastNotifiedAt: now,
    notified: type === 'reminder' ? [entry] : [...incident.notified, entry],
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

const TIER_NAMES: Record<HealthTier, string> = {
  fast: 'trò chuyện, luyện nói và tranh biện',
  smart: 'Bạn Đồng Hành, chấm bài và góp ý mã',
  offers: 'mục Ưu đãi chạy nền',
  probe: 'khoá dùng chung của mọi tính năng AI chính',
  '': '',
}

export const REASON_TEXT: Record<IncidentReason, { problem: string; action: string }> = {
  missing_key: {
    problem: 'Máy chủ không có khoá AI chính. Tính năng AI chỉ chạy được bằng AI dự phòng, nếu có.',
    action: 'Điền ANTHROPIC_API_KEY trong .env trên máy chủ rồi nạp lại ứng dụng.',
  },
  key: {
    problem: 'AI chính từ chối khoá ở lượt lỗi gần nhất.',
    action: 'Tạo khoá mới ở trang quản lý Anthropic, thay ANTHROPIC_API_KEY rồi nạp lại ứng dụng.',
  },
  permission: {
    problem: 'AI chính lỗi kéo dài; lượt lỗi gần nhất bị từ chối vì khoá không có quyền.',
    action: 'Kiểm quyền của khoá và model được phép dùng ở trang quản lý Anthropic.',
  },
  credit: {
    problem:
      'AI chính lỗi kéo dài; lượt lỗi gần nhất bị từ chối vì hết số dư hoặc chạm trần chi tiêu.',
    action: 'Nạp thêm số dư hoặc nâng trần chi tiêu ở trang quản lý Anthropic.',
  },
  high_error_rate: {
    problem: 'AI chính lỗi kéo dài.',
    action:
      'Xem trang trạng thái của Anthropic, tên model trong ANTHROPIC_FAST_MODEL và ANTHROPIC_SMART_MODEL (nếu có đặt; mục Ưu đãi dùng model ghi sẵn trong mã), rồi nhật ký ứng dụng (pm2 logs dhcb).',
  },
  all_failing: {
    problem:
      'AI chính và mọi AI dự phòng đều lỗi liên tiếp, tính tới lượt lỗi lần cuối. Người dùng có thể không nhận được câu trả lời.',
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

const tierList = (incident: Incident) => incident.tiers.map((t) => TIER_NAMES[t]).join('; ')

/** Lời mô tả sự cố, kèm nhóm tính năng đang hỏng. Dùng cho cả thư và /admin-s. */
export function describeIncident(incident: Incident): { problem: string; action: string } {
  if (!incident.reason) return { problem: '', action: '' }
  const { problem, action } = REASON_TEXT[incident.reason]
  const where =
    incident.reason === 'missing_key' || incident.tiers.length === 0
      ? ''
      : ` Nơi bị lỗi: ${tierList(incident)}.`
  return { problem: problem + where, action }
}

/** Chỉ nói điều đã thấy: khoá được chấp nhận chưa phải là đã có lượt trả lời chạy được. */
function resolvedText(incident: Incident): string {
  if (incident.kind === 'all_ai')
    return 'Ít nhất một AI đã chạy lại được. AI khác có thể vẫn đang lỗi; giờ lỗi lần cuối không tính lỗi của các AI đó sau khi đã có AI chạy lại.'
  if (incident.kind !== 'primary_ai') return 'Lần kiểm gần nhất đã đạt.'
  return incident.tiers.every((t) => t === 'probe')
    ? 'AI chính đã chấp nhận khoá.'
    : `Đã có lượt AI chính chạy được. Nơi từng bị lỗi: ${tierList(incident)}. Nơi chỉ lỗi vì khoá hoặc số dư thì tính là hết khi một tính năng khác chạy được bằng tài khoản đó.`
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
        resolvedText(incident),
        `Phát hiện lúc ${vnTime(incident.openedAt)}, lỗi lần cuối lúc ${vnTime(incident.lastBadAt)}, đóng sự cố lúc ${vnTime(incident.resolvedAt)} (giờ Việt Nam).`,
      ].join('\n')
    const { problem, action } = describeIncident(incident)
    return [
      heading,
      problem,
      `Phát hiện lúc ${vnTime(incident.openedAt)}, lỗi lần cuối lúc ${vnTime(incident.lastBadAt)} (giờ Việt Nam).`,
      `Việc cần làm: ${action}`,
    ].join('\n')
  })
  return {
    subject,
    text: [
      ...blocks,
      `Xem trạng thái: ${adminUrl}`,
      'Thư tự động. Còn lỗi mới thì nhắc lại, tối đa mỗi 24 giờ; chạy lại được thì có một thư báo hồi phục.',
    ].join('\n\n'),
  }
}
