import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express'
import { getCorsHeaders } from '@dhcb/core-auth/security'
import { MCP_PARSE_ERROR } from './mcpServer.js'

type ParserErrorStatus = 400 | 413 | 415

// AUD-SEC-009: độ sâu lồng tối đa cho thân JSON ở route nhận thân lớn (audio/ảnh base64 phẳng,
// payload thật không sâu quá vài cấp). Thân 10 MB toàn ngoặc mở tốn ~1,25 s chặn event loop và
// ~290 MB heap cho MỖI request trong JSON.parse đồng bộ — trước cả bước xác thực.
export const MAX_JSON_DEPTH = 64
const JSON_TOO_DEEP = 'dhcb.json.too.deep'

/** Quét buffer thô: có ngoặc `[`/`{` lồng quá `max` cấp (bỏ qua nội dung trong chuỗi) không. */
export function exceedsJsonDepth(buf: Uint8Array, max: number = MAX_JSON_DEPTH): boolean {
  let depth = 0
  let inString = false
  let escaped = false
  // Vòng lặp chỉ số, không `for…of`: thân phẳng hợp lệ 10 MB quét ~31 ms thay vì ~130 ms (đã đo).
  for (let i = 0; i < buf.length; i++) {
    const byte = buf[i]
    if (inString) {
      if (escaped) escaped = false
      else if (byte === 0x5c)
        escaped = true // dấu \
      else if (byte === 0x22) inString = false // dấu "
      continue
    }
    if (byte === 0x22) inString = true
    else if (byte === 0x5b || byte === 0x7b) {
      if (++depth > max) return true
    } else if ((byte === 0x5d || byte === 0x7d) && depth > 0) depth--
  }
  return false
}

/**
 * `verify` của express.json cho route giới hạn lớn: chạy trên buffer thô, TRƯỚC JSON.parse.
 * body-parser bọc lỗi ném ra thành status 403 giữ nguyên `type`; bộ xử lý lỗi dưới đây đổi sang 400.
 */
export function rejectDeepJson(_req: unknown, _res: unknown, buf: Buffer): void {
  if (exceedsJsonDepth(buf))
    throw Object.assign(new Error('JSON lồng quá sâu'), { type: JSON_TOO_DEEP })
}

const messages: Record<ParserErrorStatus, string> = {
  400: 'Nội dung yêu cầu không hợp lệ',
  413: 'Nội dung yêu cầu vượt quá giới hạn cho phép',
  415: 'Định dạng nội dung yêu cầu không được hỗ trợ',
}

function parserErrorStatus(error: unknown): ParserErrorStatus | undefined {
  if (typeof error !== 'object' || error === null || !('type' in error) || !('status' in error))
    return undefined

  // Chỉ nhận đúng cặp type/status do body-parser phát ra; lỗi khác vẫn tới bộ xử lý kế tiếp.
  switch (error.type) {
    case 'entity.parse.failed':
    case 'request.aborted':
    case 'request.size.invalid':
      return error.status === 400 ? 400 : undefined
    case JSON_TOO_DEEP:
      // `type` do chính `rejectDeepJson` đặt (body-parser đổi status thành 403) — client không giả được.
      return 400
    case 'entity.too.large':
      return error.status === 413 ? 413 : undefined
    case 'charset.unsupported':
    case 'encoding.unsupported':
      return error.status === 415 ? 415 : undefined
    default:
      return undefined
  }
}

// Ghi phản hồi lỗi parser: header an toàn + CORS + no-store, body do người gọi chọn.
// Express 5.3 log nguyên lỗi; body-parser đính body thô (có thể chứa mật khẩu/token) nên
// không log/capture lỗi này và không chuyển nó cho default handler.
function sendParserError(
  req: ExpressRequest,
  res: ExpressResponse,
  applySecurityHeaders: (res: ExpressResponse) => void,
  status: ParserErrorStatus,
  body: unknown,
): void {
  if (res.headersSent || res.destroyed) {
    res.destroy()
    return
  }
  applySecurityHeaders(res)
  // Chỉ cần Origin cho chính sách CORS chung; không dựng URL từ Host do client gửi.
  const corsRequest = new Request('http://localhost', {
    headers: { Origin: req.get('Origin') ?? '' },
  })
  for (const [name, value] of Object.entries(getCorsHeaders(corsRequest)))
    res.setHeader(name, value)
  res.setHeader('Cache-Control', 'no-store')
  res.status(status).json(body)
}

export function createRequestBodyErrorHandler(
  applySecurityHeaders: (res: ExpressResponse) => void,
) {
  return (error: unknown, req: ExpressRequest, res: ExpressResponse, next: NextFunction): void => {
    const status = parserErrorStatus(error)
    if (status === undefined) {
      next(error)
      return
    }
    sendParserError(req, res, applySecurityHeaders, status, { error: messages[status] })
  }
}

// Riêng /api/mcp: JSON hỏng phải trả lỗi JSON-RPC -32700 (spec MCP/JSON-RPC 2.0), không phải
// `{error}` chung — express.json chạy TRƯỚC handler nên handler không bao giờ thấy lỗi này
// (AUD-CODE-004). Lắp ngay sau express.json, trước bộ xử lý chung ở cuối chuỗi; mọi lỗi khác
// (413, 415…) chuyển tiếp cho bộ xử lý chung.
export function createMcpBodyErrorHandler(applySecurityHeaders: (res: ExpressResponse) => void) {
  return (error: unknown, req: ExpressRequest, res: ExpressResponse, next: NextFunction): void => {
    const isParseFailure =
      typeof error === 'object' &&
      error !== null &&
      'type' in error &&
      error.type === 'entity.parse.failed' &&
      'status' in error &&
      error.status === 400
    if (!isParseFailure) {
      next(error)
      return
    }
    sendParserError(req, res, applySecurityHeaders, 400, MCP_PARSE_ERROR)
  }
}
