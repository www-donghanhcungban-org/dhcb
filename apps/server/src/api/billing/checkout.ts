// api/checkout.ts — ĐÃ NGỪNG nhận đơn mua VIP (2026-12-26): nền tảng miễn phí cho mọi người.
// Giữ đường dẫn để ứng dụng bản cũ còn mở nhận được lời giải thích thay vì lỗi 404. Webhook, tra
// trạng thái, huỷ đơn và đối soát vẫn chạy để tiền của đơn cũ được xử lý.
// Đặc tả: docs/specs/2026-12-26-mien-phi-va-dong-gop.md
import { getCorsHeaders, SECURITY_HEADERS } from '@dhcb/core-auth/security'
import { jsonResponse } from '@dhcb/core-http/http'

export default async function handler(req: Request): Promise<Response> {
  const headers = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, headers)
  return jsonResponse(
    { error: 'Nền tảng nay miễn phí nên không còn bán gói. Tải lại trang để dùng bản mới.' },
    410,
    headers,
  )
}

export const config = { runtime: 'edge' }
