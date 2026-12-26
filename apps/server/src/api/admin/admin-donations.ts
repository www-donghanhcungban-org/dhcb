// api/admin-donations.ts — Admin xem, ẩn hoặc hiện lại từng khoản đóng góp.
//
// GET  /api/admin-donations
// POST /api/admin-donations  body { id: string, hidden: boolean }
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
import { readJsonBody, validateBody } from '@dhcb/core-http/validation'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import type { AdminDonation } from '@dhcb/core-contracts/donation'

const BodySchema = z.object({ id: z.string().uuid(), hidden: z.boolean() })

export default async function handler(req: Request): Promise<Response> {
  const headers = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 30, 'admin-donations'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/admin-donations' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, headers)
  }

  const auth = await validateAuth(req)
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, headers)
  if (!isAdminUser(auth.userId)) {
    logSecurityEvent('ADMIN_ACCESS_DENIED', clientIp, { path: '/api/admin-donations' })
    return jsonResponse({ error: 'Chỉ admin mới truy cập được' }, 403, headers)
  }

  if (req.method === 'GET') {
    const { rows } = await getPgPool().query<AdminDonation>(
      `select id, display_name as name, amount_vnd as "amountVnd", hidden,
              to_char(received_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as date
         from public.donations
        order by received_at desc
        limit 200`,
    )
    return jsonResponse({ donations: rows }, 200, headers)
  }

  if (req.method === 'POST') {
    const parsed = await readJsonBody(req)
    if (!parsed.ok)
      return jsonResponse({ error: parsed.error.message }, parsed.error.status, headers)
    const val = validateBody(BodySchema, parsed.raw)
    if (!val.ok) return jsonResponse({ error: val.error.message }, val.error.status, headers)
    const { rowCount } = await getPgPool().query(
      'update public.donations set hidden = $2 where id = $1',
      [val.data.id, val.data.hidden],
    )
    if (!rowCount) return jsonResponse({ error: 'Không tìm thấy khoản này' }, 404, headers)
    return jsonResponse({ ok: true }, 200, headers)
  }

  return jsonResponse({ error: 'Method not allowed' }, 405, headers)
}
