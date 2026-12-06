import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express'
import { getCorsHeaders } from '@dhcb/core-auth/security'
import { MCP_PARSE_ERROR } from './mcpServer.js'

type ParserErrorStatus = 400 | 413 | 415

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
