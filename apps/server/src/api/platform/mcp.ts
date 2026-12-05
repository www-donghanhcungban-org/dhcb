// api/mcp.ts — Điểm cuối MCP công khai, CHỈ-ĐỌC (Streamable HTTP, không phiên).
// Logic giao thức + công cụ nằm ở apps/server/src/mcpServer.ts (thuần, có test); file này chỉ lo
// phần HTTP: phương thức, giới hạn tần suất, đọc JSON.
//
// POST /api/mcp   — một thông điệp JSON-RPC (hoặc mảng) → 200 JSON | 202 (chỉ thông báo)
// GET/DELETE      — 405: không có luồng SSE và không có phiên để đóng (spec cho phép)
//
// Không xác thực vì không có gì nhạy cảm: công cụ chỉ đọc llms.txt + sổ môn học công khai.
// Vẫn đếm lượt theo IP (60/phút) để một client không dồn dập làm nghẽn tiến trình dùng chung.

import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import { getLlmsIndex } from '../../llmsIndex.js'
import { handleMcpPayload, MCP_PARSE_ERROR } from '../../mcpServer.js'

const MCP_RATE_LIMIT_PER_MIN = 60

export default async function handler(req: Request): Promise<Response> {
  const allHeaders = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: allHeaders })
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, {
      ...allHeaders,
      Allow: 'POST, OPTIONS',
    })
  }

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, MCP_RATE_LIMIT_PER_MIN, 'mcp'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/mcp' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, {
      ...allHeaders,
      'Retry-After': '60',
    })
  }

  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return jsonResponse(MCP_PARSE_ERROR, 400, allHeaders)
  }

  const result = handleMcpPayload(payload, { getLlms: () => getLlmsIndex() })
  if (result.kind === 'accepted') return new Response(null, { status: 202, headers: allHeaders })
  return jsonResponse(result.body, 200, allHeaders)
}
