// api/admin-settings.ts — Cho ADMIN (xác thực qua ADMIN_USER_IDS, xem _lib/adminAuth.ts) đọc/sửa cấu
// hình vận hành trong bảng app_settings: cầu dao AI và bảng xếp hạng.
//
// GET  /api/admin-settings   (cần đăng nhập — cookie, user phải nằm trong ADMIN_USER_IDS)
// POST /api/admin-settings   body: { aiCircuitBreaker?: boolean, leaderboardEnabled?: boolean }

import { z } from 'zod'
import { getPgPool } from '@dhcb/core-db/pgPool'
import {
  validateAuth,
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { isAdminUser } from '@dhcb/core-auth/adminAuth'
import { getAppSettings } from '@dhcb/core-db/settings'
import { invalidateSettingsEverywhere } from '../_lib/settingsSync.js'
import { readJsonBody, validateBody } from '@dhcb/core-http/validation'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'

const UpdateSchema = z.object({
  // Cầu dao khẩn cấp chặn toàn bộ lượt gọi AI — KHÔNG đặt .default() ở đây: client cũ (chưa
  // có UI cho field này) sẽ không gửi lên, và nếu default về false thì MỖI LẦN admin lưu cấu
  // hình khác (vd đổi hạn mức) sẽ vô tình bật lại AI dù trước đó đã chủ động tắt khẩn cấp. Xử
  // lý "giữ nguyên giá trị cũ nếu client không gửi" ở handler bên dưới.
  aiCircuitBreaker: z.boolean().optional(),
  // Bật/tắt bảng xếp hạng — cùng lý do KHÔNG .default(): client cũ không gửi thì phải giữ
  // nguyên giá trị đang có, không âm thầm bật/tắt lại.
  leaderboardEnabled: z.boolean().optional(),
})

export default async function handler(req: Request): Promise<Response> {
  const allHeaders = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: allHeaders })

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 20, 'admin-settings'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/admin-settings' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, allHeaders)
  }

  const auth = await validateAuth(req)
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

  if (!isAdminUser(auth.userId)) {
    logSecurityEvent('ADMIN_ACCESS_DENIED', clientIp, { path: '/api/admin-settings' })
    return jsonResponse({ error: 'Chỉ admin mới truy cập được' }, 403, allHeaders)
  }

  // Trang admin KHÔNG được thấy/ghi đè bằng cấu hình MẶC ĐỊNH khi CSDL lỗi (audit 2026-10-10,
  // E1.7): bản mặc định có cầu dao TẮT — admin bấm lưu lúc đó sẽ vô tình bật lại AI. Lỗi đọc
  // → ném ra để adapter trả 500.
  if (req.method === 'GET') {
    const settings = await getAppSettings({ requireAvailable: true })
    return jsonResponse(settings, 200, allHeaders)
  }

  if (req.method === 'POST') {
    const bodyResult = await readJsonBody(req)
    if (!bodyResult.ok) {
      return jsonResponse({ error: bodyResult.error.message }, bodyResult.error.status, allHeaders)
    }
    const parsed = validateBody(UpdateSchema, bodyResult.raw)
    if (!parsed.ok) {
      return jsonResponse({ error: parsed.error.message }, parsed.error.status, allHeaders)
    }
    // Giữ nguyên giá trị cũ nếu client không gửi field này (xem comment ở UpdateSchema): làm
    // NGAY TRONG SQL bằng coalesce, không đọc `getAppSettings()` trước — bản đọc đó có thể là
    // cache 30s của tiến trình này (PM2 chạy nhiều tiến trình), ghi lại giá trị cũ sẽ lật
    // ngược cầu dao vừa bật ở tiến trình khác.
    const pool = getPgPool()
    const result = await pool.query(
      `update public.app_settings set
         ai_circuit_breaker = coalesce($1::boolean, ai_circuit_breaker),
         leaderboard_enabled = coalesce($2::boolean, leaderboard_enabled),
         updated_at = now()
       where id = 1`,
      [parsed.data.aiCircuitBreaker ?? null, parsed.data.leaderboardEnabled ?? null],
    )
    if (result.rowCount !== 1) {
      console.error('[admin-settings] app_settings id=1 không tồn tại — chưa ghi được cấu hình')
      return jsonResponse({ error: 'Chưa lưu được cấu hình — thử lại sau' }, 500, allHeaders)
    }
    invalidateSettingsEverywhere()

    const updated = await getAppSettings({ requireAvailable: true })
    return jsonResponse(updated, 200, allHeaders)
  }

  return jsonResponse({ error: 'Method not allowed' }, 405, allHeaders)
}

export const config = { runtime: 'edge' }
