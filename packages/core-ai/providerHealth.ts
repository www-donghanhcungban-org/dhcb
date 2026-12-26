// packages/core-ai/providerHealth.ts — Ghi KẾT QUẢ THẬT của mỗi lượt gọi AI (được / bị từ chối /
// lỗi) để bộ cảnh báo sự cố đọc (docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md).
//
// Khác `incrementCounter('ai_anthropic_status_*')`: bộ đếm đó nằm trong RAM từng tiến trình, mất khi
// khởi động lại và chỉ có ở /api/agent. Ở đây đếm ngay tại hàm gọi nhà cung cấp, rồi mỗi phút mỗi
// tiến trình cộng dồn vào Postgres.
//
// MỘT LƯỢT = một câu trả lời được yêu cầu ở một nhà cung cấp, ghi theo kết quả cuối. Các lần thử bên trong
// (khoá/model khác của Groq, SDK gọi lại, từng bước của vòng công cụ) không đếm riêng: đếm theo lần thử thì
// một khoá hỏng trong bể thành "lỗi quá nửa" dù người dùng luôn được trả lời.
//
// Phạm vi: mọi lượt SINH VĂN BẢN của Claude (kể cả mục Ưu đãi chạy nền), Groq và Gemini. KHÔNG tính
// giọng nói (Gemini Live, TTS, STT), embedding và nhận diện ảnh.
//
// Chỉ lưu SỐ ĐẾM theo loại kết quả: không người dùng, không nội dung, không thông báo lỗi.
// Ghi nhận không bao giờ ném và không gọi mạng/CSDL, nên không làm chậm hay hỏng lượt trả lời.

import type { Pool } from 'pg'
import type { AnthropicTier } from './aiConfig.js'

export type HealthProvider = 'anthropic' | 'groq' | 'gemini'
/**
 * key: khoá bị từ chối (401) · permission: khoá không có quyền (403) · credit: hết số dư hoặc chạm
 * trần chi tiêu (402, 400 có nói tới số dư) · transient: rớt mạng, hết giờ, nghẽn, 5xx — có thể tự
 * hết · error: mọi lỗi khác (sai tên model, body hỏng…), chỉ hết khi có lượt chạy được.
 */
export type CallOutcome = 'ok' | 'key' | 'permission' | 'credit' | 'transient' | 'error'
/** Bậc model Claude; `probe` = lời gọi kiểm khoá miễn phí; '' = nhà cung cấp không chia bậc. */
export type HealthTier = AnthropicTier | 'probe' | ''

export const OUTCOME_BUCKET_MS = 5 * 60_000
/** Ghi CSDL hỏng thì giữ số đếm lại chờ lần sau, nhưng không giữ quá mức này. */
const MAX_PENDING_MS = 2 * 60 * 60_000

interface PendingOutcome {
  bucket: number
  provider: HealthProvider
  tier: HealthTier
  outcome: CallOutcome
  calls: number
  lastAt: number
}

let pending = new Map<string, PendingOutcome>()

function add(entry: PendingOutcome): void {
  const key = `${entry.bucket}|${entry.provider}|${entry.tier}|${entry.outcome}`
  const current = pending.get(key)
  if (!current) {
    pending.set(key, { ...entry })
    return
  }
  current.calls += entry.calls
  current.lastAt = Math.max(current.lastAt, entry.lastAt)
}

/** Phân loại lỗi HTTP. `text` chỉ dùng để dò chữ "số dư/trần chi tiêu", không được lưu lại. */
export function outcomeFromHttp(status: number, text = ''): Exclude<CallOutcome, 'ok'> {
  if (status === 401) return 'key'
  if (status === 402) return 'credit'
  if (status === 400 && /credit balance|usage limits?\b|billing/i.test(text)) return 'credit'
  if (status === 403) return 'permission'
  if (status === 408 || status === 429 || status >= 500) return 'transient'
  return 'error'
}

export function recordProviderOutcome(
  provider: HealthProvider,
  outcome: CallOutcome,
  tier: HealthTier = '',
  now: number = Date.now(),
): void {
  add({
    bucket: Math.floor(now / OUTCOME_BUCKET_MS) * OUTCOME_BUCKET_MS,
    provider,
    tier,
    outcome,
    calls: 1,
    lastAt: now,
  })
}

type AnthropicOutcomeLike =
  | { kind: 'success' }
  | { kind: 'unusable'; reason: string }
  | { kind: 'api_error'; status: number; message: string }
  | { kind: 'network_error' }

/** Ghi kết quả một lượt Claude (`callAnthropicText`, hoặc trọn một vòng công cụ). */
export function recordAnthropicOutcome(result: AnthropicOutcomeLike, tier: AnthropicTier): void {
  if (result.kind === 'success') recordProviderOutcome('anthropic', 'ok', tier)
  else if (result.kind === 'unusable') {
    // Từ chối nội dung và hội thoại quá dài là do nội dung gửi lên, nhà cung cấp vẫn đang sống.
    const alive = result.reason === 'refusal' || result.reason === 'context_exceeded'
    recordProviderOutcome('anthropic', alive ? 'ok' : 'error', tier)
  } else if (result.kind === 'api_error') {
    recordProviderOutcome('anthropic', outcomeFromHttp(result.status, result.message), tier)
  } else recordProviderOutcome('anthropic', 'transient', tier)
}

/** Khai tại chỗ như `AnthropicOutcomeLike`: nhập kiểu từ nơi gọi sẽ thành chu trình import. */
type GroqOutcomeLike =
  | { kind: 'success'; text: string }
  | { kind: 'http_error'; status: number; bodyText: string }
  | { kind: 'network_error' | 'malformed_body' }

/** Câu trả lời rỗng là lỗi, như ở Claude và Gemini. */
export function recordGroqOutcome(result: GroqOutcomeLike): void {
  if (result.kind === 'success') recordProviderOutcome('groq', result.text.trim() ? 'ok' : 'error')
  else if (result.kind === 'http_error')
    recordProviderOutcome('groq', outcomeFromHttp(result.status, result.bodyText))
  else recordProviderOutcome('groq', 'error')
}

/** Cộng dồn số đếm đang giữ vào Postgres. Lỗi thì giữ lại cho lần sau rồi ném cho nơi gọi ghi log. */
export async function flushProviderOutcomes(
  pool: Pick<Pool, 'query'>,
  now: number = Date.now(),
): Promise<void> {
  if (pending.size === 0) return
  const batch = pending
  pending = new Map()
  // Sắp thứ tự cố định: hai tiến trình cộng cùng lúc khoá dòng theo cùng chiều, không deadlock.
  const rows = [...batch.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v)
  try {
    await pool.query(
      `insert into platform.ai_call_outcomes (bucket, provider, tier, outcome, calls, last_at)
       select * from unnest($1::timestamptz[], $2::text[], $3::text[], $4::text[], $5::int[],
                            $6::timestamptz[])
       on conflict (bucket, provider, tier, outcome) do update set
         calls   = platform.ai_call_outcomes.calls + excluded.calls,
         last_at = greatest(platform.ai_call_outcomes.last_at, excluded.last_at)`,
      [
        rows.map((r) => new Date(r.bucket)),
        rows.map((r) => r.provider),
        rows.map((r) => r.tier),
        rows.map((r) => r.outcome),
        rows.map((r) => r.calls),
        rows.map((r) => new Date(r.lastAt)),
      ],
    )
  } catch (err) {
    for (const row of rows) if (now - row.bucket <= MAX_PENDING_MS) add(row)
    throw err
  }
}

/** Chỉ dùng trong test. */
export function resetProviderOutcomes(): void {
  pending = new Map()
}
