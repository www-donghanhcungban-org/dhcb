// @vitest-environment node
// Test KHÁM PHÁ CHO TÁC TỬ AI. Dựng Express thật (cổng ngẫu nhiên) + đọc skill/llms.txt THẬT của
// repo, để chứng minh: mọi thứ tài liệu khám phá khai ra đều có thật và nhất quán với nhau —
// đúng điều changelog 0584 sợ khi từng chọn 404 thay vì khai khống.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import express from 'express'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import mcpHandler from './api/platform/mcp.js'
import {
  acceptsMarkdown,
  AGENT_PATHS,
  API_DOC_SKILL,
  buildAiCatalog,
  buildApiCatalog,
  buildLinkHeader,
  buildMcpServerCard,
  buildOpenApi,
  buildSkillsIndex,
  estimateMarkdownTokens,
  loadAgentSkills,
  parseSkillFrontmatter,
  registerAgentDiscovery,
  SKILLS_SCHEMA_URI,
} from './agentDiscovery.js'
import { readLlmsIndex } from './llmsIndex.js'
import { wrapEdge } from './routes.js'
import { SITE_ORIGIN } from './siteOrigin.js'

const PUBLIC_DIR = path.join(__dirname, '..', '..', 'dhcb', 'public')
const SKILLS_DIR = path.join(PUBLIC_DIR, 'agent-skills')
const llms = readLlmsIndex([PUBLIC_DIR])!

interface Reply {
  status: number
  headers: http.IncomingHttpHeaders
  body: string
}

let server: http.Server
let port: number

beforeAll(async () => {
  const app = express()
  registerAgentDiscovery(app, {
    appliesToHost: (h) => h !== 'hub.test',
    skillsDirs: ['/khong/ton/tai', SKILLS_DIR],
    getLlms: () => llms,
  })
  // Mô phỏng phần còn lại của server.ts: API MCP thật, 404 cho /.well-known còn lại, SPA fallback.
  app.use(express.json({ limit: '64kb' }))
  app.all('/api/mcp', wrapEdge(mcpHandler))
  app.all('/.well-known/*splat', (_req, res) => {
    res.status(404).type('text/plain').send('Not found')
  })
  app.get('/{*splat}', (_req, res) => {
    res.type('html').send('<!doctype html><title>app</title>')
  })
  server = http.createServer(app)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  port = (server.address() as AddressInfo).port
})

afterAll(() => new Promise<void>((r) => server.close(() => r())))

function request(
  method: string,
  url: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () =>
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        }),
      )
    })
    req.on('error', reject)
    if (body !== undefined) req.write(body)
    req.end()
  })
}
const get = (url: string, headers: Record<string, string> = {}) => request('GET', url, headers)
const pathOf = (u: string) => new URL(u).pathname

describe('acceptsMarkdown', () => {
  it.each([
    ['text/markdown', true],
    ['text/markdown, text/html;q=0.8', true],
    ['text/html;q=0.8, text/markdown', true],
    ['TEXT/Markdown; q=0.9', true],
    ['text/markdown, text/html', true], // hoà: client nêu tường minh markdown → ưu tiên
    ['text/html, text/markdown;q=0.5', false],
    ['text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', false], // trình duyệt
    ['*/*', false], // curl, crawler
    ['text/markdown;q=0', false],
    ['text/*', false],
    ['', false],
    [undefined, false],
  ])('Accept %j → %s', (accept, expected) => {
    expect(acceptsMarkdown(accept)).toBe(expected)
  })

  it('Accept dị dạng không làm ném lỗi', () => {
    expect(acceptsMarkdown(',,;;q=abc, text/markdown;q=')).toBe(true)
    expect(() => acceptsMarkdown('text/markdown;q=NaN')).not.toThrow()
  })

  it('ước lượng token ≈ ký tự / 4, làm tròn lên', () => {
    expect(estimateMarkdownTokens('a'.repeat(9))).toBe(3)
    expect(estimateMarkdownTokens('')).toBe(0)
  })
})

describe('Link header (RFC 8288)', () => {
  it('chỉ dùng kiểu quan hệ ĐÃ ĐĂNG KÝ IANA và có api-catalog', () => {
    const rels = [...buildLinkHeader().matchAll(/rel="([^"]+)"/g)].map((m) => m[1])
    expect(rels).toEqual(['api-catalog', 'service-desc', 'service-doc', 'describedby'])
  })

  it('mọi đích của Link header tồn tại thật trên server', async () => {
    const targets = [...buildLinkHeader().matchAll(/<([^>]+)>/g)].map((m) => m[1]!)
    for (const target of targets) {
      const r = await get(target)
      // llms.txt do static phục vụ ở server.ts thật; ở app thử nó rơi vào fallback HTML 200.
      expect(r.status, target).toBe(200)
    }
    expect(targets).toContain(AGENT_PATHS.apiCatalog)
  })

  it('có trên trang chủ và trang điều hướng; KHÔNG có trên API/file/.well-known', async () => {
    expect((await get('/')).headers.link).toBe(buildLinkHeader())
    expect((await get('/goc-hoc-tap/english')).headers.link).toBe(buildLinkHeader())
    expect((await get('/llms.txt')).headers.link).toBeUndefined()
    expect((await get('/.well-known/api-catalog')).headers.link).toBeUndefined()
    expect((await get('/api/health')).headers.link).toBeUndefined()
  })

  it('không áp cho host hub', async () => {
    expect((await get('/', { Host: 'hub.test' })).headers.link).toBeUndefined()
  })
})

describe('Markdown cho tác tử (trang chủ)', () => {
  it('Accept: text/markdown → Markdown + Content-Type + x-markdown-tokens + Vary', async () => {
    const r = await get('/', { Accept: 'text/markdown' })
    expect(r.status).toBe(200)
    expect(r.headers['content-type']).toMatch(/^text\/markdown/)
    expect(r.body).toBe(llms.markdown)
    expect(Number(r.headers['x-markdown-tokens'])).toBe(estimateMarkdownTokens(llms.markdown))
    expect(r.headers.vary).toMatch(/Accept/i)
    expect(r.headers.link).toBe(buildLinkHeader())
  })

  it('HTML vẫn là mặc định: không Accept, `*/*`, và Accept của trình duyệt', async () => {
    for (const accept of [undefined, '*/*', 'text/html,application/xhtml+xml,*/*;q=0.8']) {
      const r = await get('/', accept ? { Accept: accept } : {})
      expect(r.headers['content-type'], String(accept)).toMatch(/text\/html/)
      expect(r.headers['x-markdown-tokens']).toBeUndefined()
      // Vary: Accept cả ở biểu diễn HTML, để cache không phục vụ nhầm bản.
      expect(r.headers.vary).toMatch(/Accept/i)
    }
  })

  it('trang khác không có bản Markdown thật → vẫn HTML (không trả llms.txt giả làm trang đó)', async () => {
    const r = await get('/goc-hoc-tap/english', { Accept: 'text/markdown' })
    expect(r.headers['content-type']).toMatch(/text\/html/)
  })

  it('HEAD cũng đúng, và host hub không bị áp', async () => {
    const head = await request('HEAD', '/', { Accept: 'text/markdown' })
    expect(head.headers['content-type']).toMatch(/^text\/markdown/)
    const hub = await get('/', { Accept: 'text/markdown', Host: 'hub.test' })
    expect(hub.headers['content-type']).toMatch(/text\/html/)
  })
})

describe('/.well-known/api-catalog (RFC 9727)', () => {
  it('application/linkset+json, 200, linkset có anchor + service-desc/doc/status', async () => {
    const r = await get(AGENT_PATHS.apiCatalog)
    expect(r.status).toBe(200)
    expect(r.headers['content-type']).toMatch(/^application\/linkset\+json/)
    const doc = JSON.parse(r.body) as ReturnType<typeof buildApiCatalog>
    expect(Array.isArray(doc.linkset)).toBe(true)
    for (const entry of doc.linkset) {
      expect(entry.anchor).toMatch(/^https:\/\//)
      for (const rel of ['service-desc', 'service-doc', 'status'] as const) {
        expect(entry[rel]?.[0]?.href, `${entry.anchor} ${rel}`).toMatch(/^https:\/\//)
      }
    }
  })

  it('mọi href trong catalog (cùng origin) mở được trên server', async () => {
    const doc = buildApiCatalog()
    const hrefs = doc.linkset.flatMap((e) =>
      [...e['service-desc'], ...e['service-doc'], ...e.status].map((l) => l.href),
    )
    for (const href of hrefs.filter((h) => !pathOf(h).startsWith('/api/'))) {
      expect((await get(pathOf(href))).status, href).toBe(200)
    }
  })
})

describe('OpenAPI + đường dẫn API công khai', () => {
  const routesSrc = readFileSync(path.join(__dirname, 'routes.ts'), 'utf8')
  const serverSrc = readFileSync(path.join(__dirname, 'server.ts'), 'utf8')

  it('/openapi.json là OpenAPI 3.1 hợp lệ về hình dạng', async () => {
    const r = await get(AGENT_PATHS.openApi)
    expect(r.headers['content-type']).toMatch(/^application\/vnd\.oai\.openapi\+json/)
    const doc = JSON.parse(r.body) as ReturnType<typeof buildOpenApi>
    expect(doc.openapi).toBe('3.1.0')
    expect(doc.servers[0]?.url).toBe(SITE_ORIGIN)
  })

  it('mỗi đường dẫn khai trong OpenAPI có route thật trong routes.ts/server.ts', () => {
    for (const p of Object.keys(buildOpenApi().paths)) {
      expect(routesSrc + serverSrc, p).toContain(`'${p}'`)
    }
  })

  it('/api/mcp đã đăng ký trong routes.ts', () => {
    expect(routesSrc).toContain("app.all('/api/mcp', wrapEdge(mcpHandler))")
  })
})

describe('thẻ máy chủ MCP', () => {
  it('có serverInfo{name,version}, transport endpoint tuyệt đối, capabilities', async () => {
    const r = await get(AGENT_PATHS.mcpServerCard)
    expect(r.status).toBe(200)
    const card = JSON.parse(r.body) as ReturnType<typeof buildMcpServerCard>
    expect(card.serverInfo.name).toBeTruthy()
    expect(card.serverInfo.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(card.transport.endpoint).toBe(`${SITE_ORIGIN}/api/mcp`)
    expect(card.endpoint).toBe(card.transport.endpoint)
    expect(card.capabilities.tools).toBeDefined()
  })

  it('khớp với máy chủ MCP THẬT: initialize trả cùng serverInfo; tools/list cùng danh sách', async () => {
    const card = buildMcpServerCard()
    const init = await request(
      'POST',
      '/api/mcp',
      { 'Content-Type': 'application/json' },
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: card.protocolVersion },
      }),
    )
    const initBody = JSON.parse(init.body) as {
      result: { serverInfo: unknown; protocolVersion: string }
    }
    expect(initBody.result.serverInfo).toEqual(card.serverInfo)
    expect(initBody.result.protocolVersion).toBe(card.protocolVersion)

    const list = await request(
      'POST',
      '/api/mcp',
      { 'Content-Type': 'application/json' },
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    )
    const names = (
      JSON.parse(list.body) as { result: { tools: { name: string }[] } }
    ).result.tools.map((t) => t.name)
    expect(names).toEqual(card.tools.map((t) => t.name))
  })
})

describe('POST /api/mcp (HTTP)', () => {
  const json = { 'Content-Type': 'application/json' }

  it('thông báo → 202 không thân', async () => {
    const r = await request(
      'POST',
      '/api/mcp',
      json,
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    )
    expect(r.status).toBe(202)
    expect(r.body).toBe('')
  })

  it('GET/DELETE → 405 kèm Allow (không có luồng SSE, không có phiên)', async () => {
    for (const method of ['GET', 'DELETE']) {
      const r = await request(method, '/api/mcp')
      expect(r.status, method).toBe(405)
      expect(r.headers.allow).toContain('POST')
    }
  })

  it('OPTIONS → 204 không thân, kèm header an toàn (preflight)', async () => {
    const r = await request('OPTIONS', '/api/mcp', { Origin: 'https://www.donghanhcungban.org' })
    expect(r.status).toBe(204)
    expect(r.body).toBe('')
    expect(r.headers['x-content-type-options']).toBe('nosniff')
  })

  it('quá 60 lượt/phút từ một IP → 429 kèm Retry-After, IP khác không bị ảnh hưởng', async () => {
    const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })
    const from = (ip: string) => request('POST', '/api/mcp', { ...json, 'X-Real-IP': ip }, ping)
    for (let i = 0; i < 60; i++) expect((await from('203.0.113.77')).status).toBe(200)
    const limited = await from('203.0.113.77')
    expect(limited.status).toBe(429)
    expect(limited.headers['retry-after']).toBe('60')
    expect((await from('203.0.113.78')).status).toBe(200)
  })

  it('thân không phải JSON → 400 với lỗi JSON-RPC -32700', async () => {
    const r = await request('POST', '/api/mcp', { 'Content-Type': 'text/plain' }, 'xx')
    expect(r.status).toBe(400)
    expect((JSON.parse(r.body) as { error: { code: number } }).error.code).toBe(-32700)
  })

  it('tools/call search_site qua HTTP trả kết quả thật từ llms.txt của repo', async () => {
    const r = await request(
      'POST',
      '/api/mcp',
      json,
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'search_site', arguments: { query: 'luyen noi' } },
      }),
    )
    expect(r.status).toBe(200)
    expect(r.body).toContain('https://www.donghanhcungban.org/goc-hoc-tap/english/luyen-noi')
    expect(r.headers['cache-control']).toBe('no-store')
  })
})

describe('chỉ mục agent skills (RFC v0.2.0)', () => {
  it('có $schema đúng và mỗi skill đủ name/type/description/url/digest', async () => {
    const r = await get(AGENT_PATHS.skillsIndex)
    expect(r.status).toBe(200)
    expect(r.headers['content-type']).toMatch(/application\/json/)
    const doc = JSON.parse(r.body) as ReturnType<typeof buildSkillsIndex>
    expect(doc.$schema).toBe(SKILLS_SCHEMA_URI)
    expect(doc.skills.length).toBeGreaterThanOrEqual(2)
    for (const s of doc.skills) {
      expect(s.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      expect(s.type).toBe('skill-md')
      expect(s.description.length).toBeGreaterThan(20)
      expect(s.digest).toMatch(/^sha256:[0-9a-f]{64}$/)
    }
  })

  it('TẢI từng url trong chỉ mục: 200, text/markdown và sha256(bytes) == digest', async () => {
    const doc = JSON.parse((await get(AGENT_PATHS.skillsIndex)).body) as ReturnType<
      typeof buildSkillsIndex
    >
    for (const s of doc.skills) {
      const r = await get(pathOf(s.url))
      expect(r.status, s.url).toBe(200)
      expect(r.headers['content-type']).toMatch(/^text\/markdown/)
      const digest = `sha256:${createHash('sha256').update(r.body, 'utf8').digest('hex')}`
      expect(digest, s.name).toBe(s.digest)
    }
  })

  it('skill tài liệu API (service-doc của Link/catalog) có thật trong chỉ mục', () => {
    const names = loadAgentSkills([SKILLS_DIR]).map((s) => s.name)
    expect(names).toContain(API_DOC_SKILL)
    expect(names).toContain('dhcb-learning-guide')
  })

  it('frontmatter khớp tên thư mục; mô tả trong chỉ mục == mô tả trong SKILL.md', () => {
    for (const s of loadAgentSkills([SKILLS_DIR])) {
      const meta = parseSkillFrontmatter(s.body.toString('utf8'))
      expect(meta).toEqual({ name: s.name, description: s.description })
    }
  })

  it('tên skill lạ / đi lạc thư mục → 404, không lộ file ngoài', async () => {
    expect((await get('/.well-known/agent-skills/khong-co/SKILL.md')).status).toBe(404)
    expect((await get('/.well-known/agent-skills/..%2f..%2fpackage.json/SKILL.md')).status).toBe(
      404,
    )
    expect((await get('/.well-known/agent-skills/%2e%2e/SKILL.md')).status).toBe(404)
  })

  it('không có thư mục skill → chỉ mục RỖNG hợp lệ, không ném', () => {
    expect(loadAgentSkills(['/khong/ton/tai'])).toEqual([])
    expect(buildSkillsIndex([]).skills).toEqual([])
  })
})

describe('danh mục ARD (/.well-known/ai-catalog.json)', () => {
  it('200, application/json, CORS *', async () => {
    const r = await get(AGENT_PATHS.aiCatalog)
    expect(r.status).toBe(200)
    expect(r.headers['content-type']).toMatch(/^application\/json/)
    expect(r.headers['access-control-allow-origin']).toBe('*')
  })

  it('cấu trúc: specVersion, host, entries; mỗi entry đúng MỘT trong url/data', () => {
    const cat = buildAiCatalog()
    expect(cat.specVersion).toBeTruthy()
    expect(cat.host.displayName).toBeTruthy()
    expect(cat.host.identifier).toBeTruthy()
    expect(cat.entries.length).toBeGreaterThan(0)
    for (const e of cat.entries as Record<string, unknown>[]) {
      expect(Number('url' in e) + Number('data' in e), String(e.identifier)).toBe(1)
      expect(e.displayName).toBeTruthy()
      expect(e.type).toMatch(/^[a-z]+\/[a-z0-9.+-]+$/)
    }
  })

  it('identifier theo urn:air, duy nhất; 2–5 representativeQueries', () => {
    const ids = buildAiCatalog().entries.map((e) => e.identifier)
    expect(new Set(ids).size).toBe(ids.length)
    for (const e of buildAiCatalog().entries) {
      expect(e.identifier).toMatch(/^urn:air:donghanhcungban\.org:[a-z0-9./-]+(:[a-z0-9-]+)?$/)
      expect(e.representativeQueries.length).toBeGreaterThanOrEqual(2)
      expect(e.representativeQueries.length).toBeLessThanOrEqual(5)
    }
  })

  it('mọi url của entry trỏ về tài nguyên CÓ THẬT trên origin chuẩn', async () => {
    for (const e of buildAiCatalog().entries) {
      expect(e.url.startsWith(`${SITE_ORIGIN}/`), e.url).toBe(true)
      expect((await get(pathOf(e.url))).status, e.url).toBe(200)
    }
  })
})

describe('đường dẫn không có tài nguyên thật vẫn 404 (không khai khống)', () => {
  it('/.well-known/ không có trong danh sách → 404', async () => {
    expect((await get('/.well-known/agent-card.json')).status).toBe(404)
    expect((await get('/.well-known/mcp.json')).status).toBe(404)
  })
})
