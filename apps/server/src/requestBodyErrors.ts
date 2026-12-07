import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express'
import { getCorsHeaders } from '@dhcb/core-auth/security'
import { MCP_PARSE_ERROR } from './mcpServer.js'

type ParserErrorStatus = 400 | 413 | 415

// AUD-SEC-011: giới hạn HÌNH DẠNG thân JSON ở route nhận thân lớn. Payload thật là object phẳng
// (≤ 5 khoá) chứa base64/chuỗi; JSON.parse đồng bộ trên thân 10 MB toàn ngoặc tốn ~1,25 s chặn event
// loop và ~290 MB heap cho MỖI request — trước cả bước xác thực.
//  - độ sâu: chặn thân lồng sâu;
//  - ngân sách token cấu trúc: chặn thân "rộng" (hàng triệu phần tử/khoá, không sâu) — đo ~0,7–1,0 s
//    cho parse + stringify lại trong wrapEdge (reviewer độc lập, changelog 0717).
export const MAX_JSON_DEPTH = 64
export const MAX_JSON_TOKENS = 1000
const JSON_TOO_DEEP = 'dhcb.json.too.deep'
const JSON_BAD_CHARSET = 'dhcb.json.bad.charset'

/**
 * Quét buffer thô (UTF-8): thân có lồng quá `maxDepth` cấp, hoặc quá `maxTokens` token cấu trúc
 * (`[` `{` `,` `:` nằm ngoài chuỗi) không. Nội dung trong chuỗi (kể cả `\"`) không tính.
 */
export function exceedsJsonShape(
  buf: Uint8Array,
  maxDepth: number = MAX_JSON_DEPTH,
  maxTokens: number = MAX_JSON_TOKENS,
): boolean {
  let depth = 0
  let tokens = 0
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
      if (++depth > maxDepth || ++tokens > maxTokens) return true
    } else if (byte === 0x5d || byte === 0x7d) {
      if (depth > 0) depth--
    } else if ((byte === 0x2c || byte === 0x3a) && ++tokens > maxTokens) return true // dấu , và :
  }
  return false
}

/**
 * `verify` của express.json cho route giới hạn lớn: chạy trên buffer thô, TRƯỚC JSON.parse.
 * body-parser bọc lỗi ném ra thành status 403 giữ nguyên `type`; bộ xử lý lỗi dưới đây đổi sang 400/415.
 *
 * Bộ quét hiểu byte theo UTF-8, nhưng body-parser nhận mọi charset bắt đầu bằng `utf-` (utf-16le,
 * utf-7…): ở charset khác, byte `00 22` của U+2200 làm bộ quét tưởng đã mở chuỗi và bỏ lọt thân sâu.
 * Client thật chỉ gửi UTF-8 nên từ chối mọi charset khác (tham số thứ 4 là charset body-parser dùng).
 */
export function rejectDeepJson(_req: unknown, _res: unknown, buf: Buffer, encoding?: string): void {
  if (encoding !== undefined && !/^utf-?8$/i.test(encoding))
    throw Object.assign(new Error('Charset JSON không được hỗ trợ'), { type: JSON_BAD_CHARSET })
  if (exceedsJsonShape(buf))
    throw Object.assign(new Error('JSON quá sâu hoặc quá nhiều phần tử'), { type: JSON_TOO_DEEP })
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
    // `type` do chính `rejectDeepJson` đặt; body-parser bọc thành status 403 (client không giả được type).
    case JSON_TOO_DEEP:
      return error.status === 403 ? 400 : undefined
    case JSON_BAD_CHARSET:
      return error.status === 403 ? 415 : undefined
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
