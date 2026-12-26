// api/support-info.ts — Thông tin chuyển khoản ĐÓNG GÓP cho dự án (công khai, không cần đăng nhập).
// Đóng góp không đổi lấy quyền lợi nên không tạo đơn và không ghi CSDL. Webhook SePay thấy khoản này
// không có mã đơn thì chỉ ghi log. Đặc tả: docs/specs/2026-12-26-mien-phi-va-dong-gop.md
//
// GET /api/support-info → { bankAccount, bankName, transferNote }
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { SUPPORT_TRANSFER_NOTE } from '@dhcb/core-billing/sepay'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'

export default async function handler(req: Request): Promise<Response> {
  const headers = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405, headers)

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 30, 'support-info'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/support-info' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, headers)
  }

  const bankAccount = process.env.SEPAY_BANK_ACCOUNT
  const bankName = process.env.SEPAY_BANK_CODE
  if (!bankAccount || !bankName) {
    console.error('[support-info] Thiếu SEPAY_BANK_ACCOUNT/SEPAY_BANK_CODE trong .env')
    return jsonResponse({ error: 'Chưa nhận được đóng góp lúc này, thử lại sau' }, 503, headers)
  }
  return jsonResponse({ bankAccount, bankName, transferNote: SUPPORT_TRANSFER_NOTE }, 200, headers)
}

export const config = { runtime: 'edge' }
