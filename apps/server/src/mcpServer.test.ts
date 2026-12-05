import { describe, it, expect } from 'vitest'
import {
  handleMcpMessage,
  handleMcpPayload,
  listMcpTools,
  negotiateProtocolVersion,
  MCP_LATEST_PROTOCOL_VERSION,
  type McpDeps,
  type JsonRpcResponse,
} from './mcpServer.js'
import { parseLlmsTxt } from './llmsIndex.js'

const llms = parseLlmsTxt(`# Site

## Mục

- [Luyện nói song ngữ](https://x.org/luyen-noi): nói → AI nghe.
- [Từ điển](https://x.org/tu-dien): tra từ.
`)
const deps: McpDeps = { getLlms: () => llms, origin: 'https://x.org' }
const noLlms: McpDeps = { getLlms: () => null, origin: 'https://x.org' }

const req = (method: string, params?: unknown, id: number | string = 1) => ({
  jsonrpc: '2.0',
  id,
  method,
  params,
})

function call(name: string, args?: unknown, d: McpDeps = deps): JsonRpcResponse {
  const r = handleMcpMessage(req('tools/call', { name, arguments: args }), d)
  expect(r).not.toBeNull()
  return r!
}

describe('initialize', () => {
  it('echo phiên bản client xin nếu hỗ trợ; khai đúng capabilities tools và không hơn', () => {
    const r = handleMcpMessage(req('initialize', { protocolVersion: '2025-03-26' }), deps)
    const result = r?.result as Record<string, unknown>
    expect(result.protocolVersion).toBe('2025-03-26')
    expect(result.capabilities).toEqual({ tools: { listChanged: false } })
    expect((result.serverInfo as { name: string }).name).toBe('dhcb-public')
  })

  it('phiên bản lạ → đề xuất bản mới nhất', () => {
    expect(negotiateProtocolVersion('1999-01-01')).toBe(MCP_LATEST_PROTOCOL_VERSION)
  })

  it('thiếu protocolVersion → -32602', () => {
    expect(handleMcpMessage(req('initialize', {}), deps)?.error?.code).toBe(-32602)
  })
})

describe('giao thức', () => {
  it('ping trả {}', () => {
    expect(handleMcpMessage(req('ping'), deps)?.result).toEqual({})
  })

  it('thông báo (không id) và phản hồi của client → không trả gì (202)', () => {
    expect(
      handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, deps),
    ).toBeNull()
    expect(handleMcpMessage({ jsonrpc: '2.0', id: 9, result: {} }, deps)).toBeNull()
    expect(handleMcpPayload({ jsonrpc: '2.0', method: 'notifications/initialized' }, deps)).toEqual(
      { kind: 'accepted' },
    )
  })

  it('phương thức không hỗ trợ (resources/prompts không khai) → -32601', () => {
    expect(handleMcpMessage(req('resources/list'), deps)?.error?.code).toBe(-32601)
    expect(handleMcpMessage(req('prompts/list'), deps)?.error?.code).toBe(-32601)
  })

  it('thân sai hình dạng → -32600, giữ id nếu đọc được', () => {
    expect(handleMcpMessage({ foo: 1 }, deps)?.error?.code).toBe(-32600)
    expect(handleMcpMessage({ jsonrpc: '1.0', id: 5, method: 'ping' }, deps)).toMatchObject({
      id: 5,
      error: { code: -32600 },
    })
    expect(handleMcpMessage('chuỗi', deps)?.error?.code).toBe(-32600)
  })

  it('mảng: chỉ trả lời các yêu cầu có id; rỗng hoặc quá dài bị từ chối', () => {
    const r = handleMcpPayload(
      [
        req('ping', undefined, 1),
        { jsonrpc: '2.0', method: 'notifications/x' },
        req('ping', undefined, 2),
      ],
      deps,
    )
    expect(r.kind).toBe('response')
    expect((r as { body: JsonRpcResponse[] }).body.map((x) => x.id)).toEqual([1, 2])
    const empty = handleMcpPayload([], deps) as { body: JsonRpcResponse }
    expect(empty.body.error?.code).toBe(-32600)
    const big = handleMcpPayload(
      Array.from({ length: 21 }, () => req('ping')),
      deps,
    ) as {
      body: JsonRpcResponse
    }
    expect(big.body.error?.code).toBe(-32600)
  })
})

describe('tools/list', () => {
  it('mọi công cụ đều khai chỉ-đọc và có inputSchema kiểu object', () => {
    const tools = listMcpTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_site_overview',
      'list_subjects',
      'search_site',
    ])
    for (const t of tools) {
      expect(t.annotations.readOnlyHint).toBe(true)
      expect(t.annotations.destructiveHint).toBe(false)
      expect(t.inputSchema.type).toBe('object')
      expect(t.inputSchema).not.toHaveProperty('$schema')
    }
  })

  it('qua JSON-RPC trả đúng danh sách đó', () => {
    const r = handleMcpMessage(req('tools/list'), deps)
    expect((r?.result as { tools: unknown[] }).tools).toHaveLength(3)
  })
})

describe('tools/call', () => {
  it('search_site: trả kết quả có cấu trúc + bản văn JSON cho client cũ', () => {
    const r = call('search_site', { query: 'luyen noi' })
    const result = r.result as {
      content: { type: string; text: string }[]
      structuredContent: { results: { url: string }[] }
    }
    expect(result.structuredContent.results[0]?.url).toBe('https://x.org/luyen-noi')
    expect(JSON.parse(result.content[0]!.text)).toEqual(result.structuredContent)
  })

  it('search_site: limit mặc định 5, tối đa 10; ngoài khoảng → isError (không ném)', () => {
    const r = call('search_site', { query: 'tu dien', limit: 99 })
    expect((r.result as { isError?: boolean }).isError).toBe(true)
  })

  it('đầu vào sai là lỗi THỰC THI công cụ (isError) để mô hình tự sửa, không phải lỗi giao thức', () => {
    const r = call('search_site', {})
    expect(r.error).toBeUndefined()
    const result = r.result as { isError: boolean; content: { text: string }[] }
    expect(result.isError).toBe(true)
    expect(result.content[0]?.text).toContain('query')
  })

  it('từ chối trường lạ (strict) — không lặng lẽ bỏ qua tham số gõ sai', () => {
    const r = call('search_site', { query: 'tu dien', quey: 'x' })
    expect((r.result as { isError?: boolean }).isError).toBe(true)
  })

  it('list_subjects: liệt kê môn THẬT của sổ môn học, URL theo origin truyền vào', () => {
    const r = call('list_subjects', {})
    const subjects = (
      r.result as { structuredContent: { subjects: { id: string; url: string }[] } }
    ).structuredContent.subjects
    const ids = subjects.map((s) => s.id)
    expect(ids).toEqual(expect.arrayContaining(['english', 'mathematics', 'programming']))
    expect(subjects.find((s) => s.id === 'english')?.url).toBe('https://x.org/goc-hoc-tap/english')
  })

  it('get_site_overview: trả nguyên văn llms.txt', () => {
    const r = call('get_site_overview', {})
    expect((r.result as { content: { text: string }[] }).content[0]?.text).toBe(llms.markdown)
  })

  it('chưa có llms.txt → isError thông báo rõ, KHÔNG bịa nội dung', () => {
    const r = call('get_site_overview', {}, noLlms)
    expect((r.result as { isError: boolean }).isError).toBe(true)
    const s = call('search_site', { query: 'tieng anh' }, noLlms)
    expect((s.result as { isError: boolean }).isError).toBe(true)
  })

  it('công cụ không tồn tại → -32602; tham số tools/call sai → -32602', () => {
    expect(call('xoa_du_lieu', {}).error?.code).toBe(-32602)
    expect(handleMcpMessage(req('tools/call', { arguments: {} }), deps)?.error?.code).toBe(-32602)
    expect(
      handleMcpMessage(req('tools/call', { name: 'search_site', arguments: [] }), deps)?.error
        ?.code,
    ).toBe(-32602)
  })
})
