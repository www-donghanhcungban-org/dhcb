// api/usage-summary.ts — Cho client đã đăng nhập đọc "hôm nay đã dùng bao nhiêu lượt AI".
//
// Đã xác minh email thì không giới hạn; chưa thì trả thêm `limit` (docs/specs/2026-12-26-gioi-han-chua-xac-minh.md).
// Tên field `plan`/`freeWeekly*` giữ theo hợp đồng cũ để bản ứng dụng đang mở không vỡ.
//
// GET /api/usage-summary  (cần đăng nhập — cookie)

import { getPgPool } from '@dhcb/core-db/pgPool'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  validateAuth,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import {
  DEFAULT_SUBJECT,
  AI_USAGE_COLUMNS,
  UNVERIFIED_DAILY_LIMIT,
  isContactVerified,
} from '@dhcb/core-billing/usage'
import { vnDateStr } from '@dhcb/core-db/date'

export default async function handler(req: Request): Promise<Response> {
  const allHeaders = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: allHeaders })
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405, allHeaders)

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 30, 'usage-summary'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/usage-summary' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, allHeaders)
  }

  const auth = await validateAuth(req)
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, allHeaders)

  try {
    const pool = getPgPool()
    const today = vnDateStr()
    // Cộng tay từng cột mode của đúng ngày + đúng môn.
    const { rows } = await pool.query<{ used: string | null }>(
      `select ${AI_USAGE_COLUMNS.join(' + ')} as used
         from public.daily_usage
        where user_id = $1 and day = $2 and subject = $3`,
      [auth.userId, today, DEFAULT_SUBJECT],
    )
    const used = Number(rows[0]?.used ?? 0)
    if (!Number.isSafeInteger(used) || used < 0) throw new Error('Invalid usage total')
    if (!(await isContactVerified(auth.userId))) {
      return jsonResponse(
        {
          plan: 'free',
          unlimited: false,
          usedToday: used,
          freeWeeklyCredit: Math.max(0, UNVERIFIED_DAILY_LIMIT - used),
          freeWeeklyCap: UNVERIFIED_DAILY_LIMIT,
        },
        200,
        { ...allHeaders, 'Cache-Control': 'no-store' },
      )
    }
    // Không gửi Infinity qua JSON; null + cờ tường minh khác với "chưa đọc được lượt".
    return jsonResponse(
      { plan: 'vip', unlimited: true, usedToday: used, freeWeeklyCredit: null, freeWeeklyCap: 0 },
      200,
      { ...allHeaders, 'Cache-Control': 'no-store' },
    )
  } catch (err) {
    console.warn('[usage-summary] lỗi đọc lượt đã dùng → fail-open (ẩn số, không chặn):', err)
    // Lỗi hạ tầng: KHÔNG bịa con số; client coi là chưa biết và ẩn đi.
    return jsonResponse({ plan: null, freeWeeklyCredit: null, freeWeeklyCap: 0 }, 200, allHeaders)
  }
}
