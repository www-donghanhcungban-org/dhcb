// api/_lib/settings.ts — Đọc cấu hình vận hành (cầu dao AI, bảng xếp hạng) do ADMIN chỉnh qua
// /api/admin-settings (bảng public.app_settings, 1 dòng duy nhất id=1). Cache trong bộ
// nhớ tiến trình (TTL ngắn) để không tra DB ở MỌI request tính lượt/giọng — usage.ts và
// promo.ts nằm trên đường nóng nhất của app (gọi ở mọi request Chat/Speaking/TTS...).
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { getPgPool } from './pgPool.js'

export interface AppSettings {
  // Cầu dao khẩn cấp chặn TOÀN BỘ lượt gọi AI (chat/writing/speaking/stt/pronounce) — admin bật
  // qua /api/admin-settings khi phát hiện chi phí bất thường. Xem api/_lib/usage.ts +
  // postgres/migrations/0005_ai_circuit_breaker.sql.
  aiCircuitBreaker: boolean
  // Bật/tắt bảng xếp hạng (Challenge.tsx → LeagueSection) — TẮT MẶC ĐỊNH (quyết định
  // 2026-07-27): ở quy mô ít người dùng, bảng gần trống khiến người mới thấy app "vắng vẻ".
  // Xem postgres/migrations/0018_leaderboard_toggle.sql.
  leaderboardEnabled: boolean
  // "Token" để client so sánh — chính là updated_at của dòng cấu hình (ISO string). Client
  // gửi lại qua header If-None-Match (xem api/app-settings.ts); server trả 304 nếu trùng,
  // client bỏ qua parse/ghi cache — KHÔNG cần tự viết cơ chế so token riêng, tận dụng đúng
  // ngữ nghĩa ETag/If-None-Match chuẩn HTTP.
  updatedAt: string
}

// Mặc định CHỈ để hiển thị khi không đọc được cấu hình. Cổng chi phí dùng requireAvailable và từ chối
// khi thiếu cấu hình. Không dùng fallback này để cho phép gọi provider.
const DEFAULT_SETTINGS: AppSettings = {
  aiCircuitBreaker: false,
  leaderboardEnabled: false,
  updatedAt: '1970-01-01T00:00:00.000Z',
}

const AppSettingsRowSchema = z.object({
  ai_circuit_breaker: z.boolean(),
  leaderboard_enabled: z.boolean().default(false),
  updated_at: z.coerce.date(),
})
type AppSettingsRow = z.infer<typeof AppSettingsRowSchema>

function rowToSettings(row: AppSettingsRow): AppSettings {
  return {
    aiCircuitBreaker: Boolean(row.ai_circuit_breaker),
    leaderboardEnabled: Boolean(row.leaderboard_enabled),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

const CACHE_TTL_MS = 30_000 // 30s — admin đổi cấu hình có hiệu lực gần như ngay, không cần restart
let cache: { value: AppSettings; fetchedAt: number } | null = null

export async function getAppSettings(
  options: { requireAvailable?: boolean; runner?: Pick<PoolClient, 'query'> } = {},
): Promise<AppSettings> {
  if (!options.runner && cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.value

  try {
    const pool = options.runner ?? getPgPool()
    const { rows } = await pool.query<AppSettingsRow>(
      'select * from public.app_settings where id = 1',
    )
    if (!rows[0]) throw new Error('app_settings chưa được cấu hình')
    const value = rowToSettings(AppSettingsRowSchema.parse(rows[0]))
    // Không chia sẻ cấu hình chưa commit với request ngoài transaction.
    if (!options.runner) cache = { value, fetchedAt: Date.now() }
    return value
  } catch (err) {
    if (options.requireAvailable) throw err
    console.warn('[settings] Không đọc được app_settings → dùng mặc định hiển thị:', err)
    return DEFAULT_SETTINGS
  }
}

// Gọi sau khi admin POST cập nhật thành công — để lần đọc TIẾP THEO thấy giá trị mới ngay,
// không phải đợi hết TTL.
export function invalidateSettingsCache(): void {
  cache = null
}
