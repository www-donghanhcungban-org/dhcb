// mcpServer.ts — Máy chủ MCP (Model Context Protocol) CHỈ-ĐỌC, công khai, không trạng thái.
//
// Vì sao có: để "thẻ máy chủ MCP" (/.well-known/mcp/server-card.json) và danh mục ARD trỏ vào một
// điểm cuối THẬT thay vì khai khống (changelog 0584 từng trả 404 đúng vì lúc đó chưa có gì để
// công bố). Đặc tả: docs/specs/2026-12-05-agent-readiness.md.
//
// Giới hạn có chủ đích — đây KHÔNG phải cổng vào ứng dụng:
//   · chỉ 3 công cụ đọc dữ liệu tĩnh công khai (llms.txt + sổ môn học); không DB, không AI, không tiền
//   · không xác thực, không phiên, không ghi gì (AGENTS.md: AI không được tự đổi trạng thái thẩm quyền)
//   · giao thức: Streamable HTTP, mỗi POST một JSON-RPC, trả JSON thường (không SSE)
//
// Tách khỏi handler HTTP (api/platform/mcp.ts) để test thuần: hàm ở đây không đụng Request/Response.

import { z } from 'zod'
import { listSupportedSubjects } from '@dhcb/core-learner/subjectRegistry'
import { subjectHomePath } from '@dhcb/core-learner/subjectHome'
import { searchLlmsEntries, type LlmsIndex } from './llmsIndex.js'
import { SITE_ORIGIN, siteUrl } from './siteOrigin.js'

/** Phiên bản giao thức hỗ trợ, mới nhất trước. Client xin bản nào trong danh sách thì echo bản đó. */
export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const
export const MCP_LATEST_PROTOCOL_VERSION = MCP_PROTOCOL_VERSIONS[0]

export const MCP_SERVER_INFO = {
  name: 'dhcb-public',
  title: 'Đồng Hành Cùng Bạn (DHCB) — công cụ công khai chỉ-đọc',
  version: '1.0.0',
} as const

export const MCP_INSTRUCTIONS =
  'Máy chủ chỉ-đọc về nền tảng học tập Đồng Hành Cùng Bạn (DHCB): môn học, các trang công khai. ' +
  'Dùng search_site để tìm đúng trang, list_subjects để xem các môn. Không có công cụ nào ghi dữ ' +
  'liệu hay đăng nhập; việc học diễn ra trên website.'

/** Tối đa số thông điệp trong một mảng (batch) — bản 2025-03-26 cho phép, 2025-06-18 bỏ. */
const MAX_BATCH = 20

// ── Công cụ ──────────────────────────────────────────────────────────────────
// Khai schema bằng Zod MỘT lần: vừa kiểm đầu vào lúc chạy, vừa sinh `inputSchema` JSON Schema cho
// tools/list và thẻ máy chủ — không có bản schema thứ hai để lệch.

const EmptyInput = z.object({}).strict()
const SearchInput = z
  .object({
    query: z
      .string()
      .trim()
      .min(2)
      .max(200)
      .describe('Từ khoá tìm kiếm, tiếng Việt hoặc tiếng Anh'),
    limit: z.number().int().min(1).max(10).default(5).describe('Số kết quả tối đa (1–10)'),
  })
  .strict()

interface ToolDef<S extends z.ZodType> {
  name: string
  title: string
  description: string
  input: S
  run: (args: z.output<S>, deps: McpDeps) => ToolResult
}

export interface ToolResult {
  text: string
  structured?: Record<string, unknown>
  isError?: boolean
}

export interface McpDeps {
  /** Trả llms.txt đã phân tích, hoặc null nếu chưa có (chưa build). */
  getLlms: () => LlmsIndex | null
  origin?: string
}

function defineTool<S extends z.ZodType>(def: ToolDef<S>): ToolDef<S> {
  return def
}

const TOOLS = [
  defineTool({
    name: 'get_site_overview',
    title: 'Tổng quan site',
    description:
      'Trả mô tả Đồng Hành Cùng Bạn dạng Markdown (nội dung llms.txt): nền tảng là gì, các môn, danh sách trang chính.',
    input: EmptyInput,
    run: (_args, deps) => {
      const llms = deps.getLlms()
      if (!llms) return { text: 'Chưa có nội dung tổng quan. Thử lại sau.', isError: true }
      return { text: llms.markdown }
    },
  }),
  defineTool({
    name: 'list_subjects',
    title: 'Danh sách môn học',
    description: 'Liệt kê các môn học DHCB đang hỗ trợ: mã môn, tên, mô tả ngắn và URL trang môn.',
    input: EmptyInput,
    run: (_args, deps) => {
      const origin = deps.origin ?? SITE_ORIGIN
      const subjects = listSupportedSubjects().map((s) => ({
        id: s.id,
        label: s.label,
        description: s.description,
        category: s.category,
        url: siteUrl(subjectHomePath(s.id), origin),
      }))
      return { text: JSON.stringify({ subjects }), structured: { subjects } }
    },
  }),
  defineTool({
    name: 'search_site',
    title: 'Tìm trang trên site',
    description:
      'Tìm các trang công khai của DHCB theo từ khoá (không phân biệt dấu). Trả tiêu đề, URL và mô tả để gửi người dùng tới đúng nơi.',
    input: SearchInput,
    run: (args, deps) => {
      const llms = deps.getLlms()
      if (!llms) return { text: 'Chưa có chỉ mục trang. Thử lại sau.', isError: true }
      const results = searchLlmsEntries(llms.entries, args.query, args.limit).map((e) => ({
        title: e.title,
        url: e.url,
        description: e.description,
        section: e.section,
      }))
      return { text: JSON.stringify({ results }), structured: { results } }
    },
  }),
]

// Công cụ nào cũng chỉ-đọc → khai rõ để client không phải hỏi xác nhận (MCP tool annotations).
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/** Mô tả công cụ theo đúng hình dạng `tools/list` trả — thẻ máy chủ dùng lại y nguyên. */
export function listMcpTools() {
  return TOOLS.map((t) => {
    // `$schema` thừa trong inputSchema của MCP; bỏ cho gọn.
    const inputSchema: Record<string, unknown> = { ...z.toJSONSchema(t.input, { io: 'input' }) }
    delete inputSchema.$schema
    return {
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema,
      annotations: { title: t.title, ...READ_ONLY_ANNOTATIONS },
    }
  })
}

// ── JSON-RPC 2.0 ─────────────────────────────────────────────────────────────

export type JsonRpcId = string | number | null

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: JsonRpcId
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

const ERR = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
} as const

function rpcError(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

const RequestShape = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string().min(1).max(100),
  params: z.unknown().optional(),
})

const InitializeParams = z.object({ protocolVersion: z.string().max(40) }).loose()
const CallParams = z.object({
  name: z.string().max(100),
  arguments: z.record(z.string(), z.unknown()).optional(),
})

/** Chọn phiên bản giao thức: echo bản client xin nếu mình hỗ trợ, không thì đề xuất bản mới nhất. */
export function negotiateProtocolVersion(requested: string): string {
  return (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : MCP_LATEST_PROTOCOL_VERSION
}

/** Xử lý MỘT thông điệp. Trả null nếu đó là thông báo/phản hồi (không cần đáp). */
export function handleMcpMessage(raw: unknown, deps: McpDeps): JsonRpcResponse | null {
  // Phản hồi từ client (có result/error, không method) và thông báo — chỉ cần nhận (202).
  if (typeof raw === 'object' && raw !== null && !('method' in raw)) {
    if ('result' in raw || 'error' in raw) return null
  }
  const parsed = RequestShape.safeParse(raw)
  if (!parsed.success) {
    const id =
      typeof raw === 'object' && raw !== null && 'id' in raw
        ? (((raw as { id?: unknown }).id as JsonRpcId | undefined) ?? null)
        : null
    return rpcError(
      typeof id === 'string' || typeof id === 'number' ? id : null,
      ERR.invalidRequest,
      'Yêu cầu JSON-RPC không hợp lệ',
    )
  }
  const { id, method, params } = parsed.data
  if (id === undefined) return null // thông báo (vd notifications/initialized)

  switch (method) {
    case 'initialize': {
      const p = InitializeParams.safeParse(params)
      if (!p.success) return rpcError(id, ERR.invalidParams, 'Thiếu protocolVersion')
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiateProtocolVersion(p.data.protocolVersion),
          capabilities: { tools: { listChanged: false } },
          serverInfo: MCP_SERVER_INFO,
          instructions: MCP_INSTRUCTIONS,
        },
      }
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} }
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: listMcpTools() } }
    case 'tools/call': {
      const p = CallParams.safeParse(params)
      if (!p.success)
        return rpcError(id, ERR.invalidParams, 'tools/call cần "name" và "arguments" là object')
      const tool = TOOLS.find((t) => t.name === p.data.name)
      if (!tool) return rpcError(id, ERR.invalidParams, `Không có công cụ "${p.data.name}"`)
      const args = tool.input.safeParse(p.data.arguments ?? {})
      if (!args.success) {
        // Lỗi đầu vào là lỗi THỰC THI công cụ (isError) chứ không phải lỗi giao thức — để mô hình
        // đọc được và tự sửa lại tham số.
        const detail = args.error.issues
          .map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`)
          .join('; ')
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Đầu vào không hợp lệ — ${detail}` }],
            isError: true,
          },
        }
      }
      // `run` nhận kiểu output của đúng schema công cụ này; mảng TOOLS trộn nhiều schema nên ép kiểu
      // ở biên duy nhất này (đầu vào đã qua safeParse của chính tool.input ngay trên).
      const out = (tool.run as (a: unknown, d: McpDeps) => ToolResult)(args.data, deps)
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: out.text }],
          ...(out.structured ? { structuredContent: out.structured } : {}),
          ...(out.isError ? { isError: true } : {}),
        },
      }
    }
    default:
      return rpcError(id, ERR.methodNotFound, `Không hỗ trợ phương thức "${method}"`)
  }
}

export type McpPayloadResult =
  { kind: 'response'; body: JsonRpcResponse | JsonRpcResponse[] } | { kind: 'accepted' }

/** Xử lý thân POST đã parse JSON: một thông điệp hoặc mảng. */
export function handleMcpPayload(payload: unknown, deps: McpDeps): McpPayloadResult {
  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > MAX_BATCH) {
      return {
        kind: 'response',
        body: rpcError(null, ERR.invalidRequest, `Mảng thông điệp phải có 1–${MAX_BATCH} phần tử`),
      }
    }
    const replies = payload
      .map((m) => handleMcpMessage(m, deps))
      .filter((r): r is JsonRpcResponse => r !== null)
    return replies.length > 0 ? { kind: 'response', body: replies } : { kind: 'accepted' }
  }
  const reply = handleMcpMessage(payload, deps)
  return reply ? { kind: 'response', body: reply } : { kind: 'accepted' }
}

export const MCP_PARSE_ERROR = rpcError(null, ERR.parse, 'JSON không hợp lệ')
