// api/contributors.ts — Danh sách người đóng góp, công khai. Tên đã che từ lúc ghi (xem
// core-contracts/donation.ts). Đặc tả: docs/specs/2026-12-26-danh-sach-dong-gop.md
//
// GET /api/contributors → { contributors: [{ name, amountVnd, date }] }
import { getPgPool } from '@dhcb/core-db/pgPool'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import type { Contributor } from '@dhcb/core-contracts/donation'

export default async function handler(req: Request): Promise<Response> {
  const headers = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405, headers)

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 30, 'contributors'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/contributors' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, headers)
  }

  try {
    const { rows } = await getPgPool().query<Contributor>(
      `select display_name as name, amount_vnd as "amountVnd",
              to_char(received_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as date
         from public.donations
        where not hidden
        order by received_at desc
        limit 50`,
    )
    return jsonResponse({ contributors: rows }, 200, headers)
  } catch (err) {
    console.warn('[contributors] không đọc được danh sách:', err)
    return jsonResponse({ error: 'Chưa đọc được danh sách, thử lại sau' }, 503, headers)
  }
}

export const config = { runtime: 'edge' }
