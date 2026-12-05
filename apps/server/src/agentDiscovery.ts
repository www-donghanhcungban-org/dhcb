// agentDiscovery.ts — Mọi thứ để tác tử AI TỰ KHÁM PHÁ site này (isitagentready.com chấm các mục):
//
//   · Link response header (RFC 8288/9727 §3)         → buildLinkHeader + middleware
//   · Markdown cho tác tử (`Accept: text/markdown`)    → acceptsMarkdown + middleware
//   · /.well-known/api-catalog  (RFC 9727, linkset)    → buildApiCatalog
//   · /openapi.json  (đặc tả phần API công khai)       → buildOpenApi
//   · /.well-known/mcp/server-card.json (SEP-1649)     → buildMcpServerCard
//   · /.well-known/agent-skills/index.json (RFC v0.2)  → loadAgentSkills + buildSkillsIndex
//   · /.well-known/ai-catalog.json (ARD)               → buildAiCatalog
//
// NGUYÊN TẮC: chỉ công bố thứ CÓ THẬT. Trước 2026-12-05 `/.well-known/*` trả 404 vì DHCB chưa có
// agent/MCP/API công khai nào (changelog 0584) — khai khống làm registry lập chỉ mục sai. Nay mỗi
// mục trỏ vào một tài nguyên chạy thật: MCP chỉ-đọc ở /api/mcp (mcpServer.ts), hai skill thật ở
// apps/dhcb/public/agent-skills/, llms.txt. Test agentDiscovery.test.ts canh để không mục nào trỏ
// vào chỗ không tồn tại. Đặc tả: docs/specs/2026-12-05-agent-readiness.md.
//
// Các hàm build* thuần (nhận origin, trả object) để test không cần dựng Express.

import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import type express from 'express'
import { getLlmsIndex, type LlmsIndex } from './llmsIndex.js'
import {
  listMcpTools,
  MCP_INSTRUCTIONS,
  MCP_LATEST_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
} from './mcpServer.js'
import { SITE_ORIGIN, SITE_PUBLISHER_DOMAIN, siteUrl } from './siteOrigin.js'

// ── Đường dẫn công bố (một nơi duy nhất — test so với route thật) ───────────────────────────
export const AGENT_PATHS = {
  apiCatalog: '/.well-known/api-catalog',
  openApi: '/openapi.json',
  mcpServerCard: '/.well-known/mcp/server-card.json',
  mcpEndpoint: '/api/mcp',
  skillsIndex: '/.well-known/agent-skills/index.json',
  aiCatalog: '/.well-known/ai-catalog.json',
  llmsTxt: '/llms.txt',
  health: '/api/health',
  planPrices: '/api/plan-prices',
} as const

/** Skill dùng làm "tài liệu API" (service-doc) — phải có thật trong public/agent-skills. */
export const API_DOC_SKILL = 'dhcb-public-api'

export const skillPath = (name: string) => `/.well-known/agent-skills/${name}/SKILL.md`

const OPENAPI_MEDIA_TYPE = 'application/vnd.oai.openapi+json'
const LINKSET_MEDIA_TYPE = 'application/linkset+json'
// RFC 9727 §3: nên kèm profile để máy biết tài liệu là danh mục API chứ không phải linkset bất kỳ.
const API_CATALOG_CONTENT_TYPE = `${LINKSET_MEDIA_TYPE}; profile="https://www.rfc-editor.org/info/rfc9727"`

// ── Link response header ────────────────────────────────────────────────────────────────────

/**
 * Giá trị header `Link` cho trang chủ/trang HTML. Chỉ dùng kiểu quan hệ ĐÃ ĐĂNG KÝ IANA
 * (api-catalog, service-desc, service-doc, describedby) — RFC 8288 đòi kiểu tự đặt phải là URI.
 * Đường dẫn tương đối theo gốc (như ví dụ RFC 9727) nên đúng trên mọi host phục vụ.
 */
export function buildLinkHeader(): string {
  return [
    `<${AGENT_PATHS.apiCatalog}>; rel="api-catalog"`,
    `<${AGENT_PATHS.openApi}>; rel="service-desc"; type="${OPENAPI_MEDIA_TYPE}"`,
    `<${skillPath(API_DOC_SKILL)}>; rel="service-doc"; type="text/markdown"`,
    `<${AGENT_PATHS.llmsTxt}>; rel="describedby"; type="text/plain"`,
  ].join(', ')
}

// ── Thương lượng nội dung Markdown ──────────────────────────────────────────────────────────

interface MediaRange {
  type: string
  q: number
}

function parseAccept(accept: string): MediaRange[] {
  return accept
    .split(',')
    .map((part) => {
      const [rawType = '', ...params] = part.trim().split(';')
      let q = 1
      for (const p of params) {
        const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p)
        if (m) q = Number.isFinite(Number(m[1])) ? Number(m[1]) : 1
      }
      return { type: rawType.trim().toLowerCase(), q }
    })
    .filter((r) => r.type.length > 0)
}

/**
 * Client có đòi Markdown không? CHỈ khi `text/markdown` được nêu TƯỜNG MINH với q > 0 và không bị
 * `text/html` (nêu tường minh) vượt mặt. Dấu sao chung (kiểu "mọi loại") KHÔNG tính: trình duyệt,
 * curl và crawler gửi nó mà không hề muốn Markdown — HTML phải luôn là mặc định.
 */
export function acceptsMarkdown(accept: string | undefined): boolean {
  if (!accept) return false
  const ranges = parseAccept(accept)
  const md = Math.max(0, ...ranges.filter((r) => r.type === 'text/markdown').map((r) => r.q))
  if (md <= 0) return false
  const html = Math.max(0, ...ranges.filter((r) => r.type === 'text/html').map((r) => r.q))
  return md >= html
}

/**
 * Ước lượng số token cho header `x-markdown-tokens` — xấp xỉ ~4 ký tự/token, KHÔNG phải số đếm
 * của một tokenizer cụ thể (tiếng Việt có dấu thường tốn hơn). Header chỉ để client dự trù ngân
 * sách ngữ cảnh, đừng dùng làm số đo chính xác.
 */
export function estimateMarkdownTokens(markdown: string): number {
  return Math.ceil(markdown.length / 4)
}

// ── API catalog (RFC 9727 + linkset RFC 9264) ───────────────────────────────────────────────

export function buildApiCatalog(origin: string = SITE_ORIGIN) {
  const doc = [{ href: siteUrl(skillPath(API_DOC_SKILL), origin), type: 'text/markdown' }]
  return {
    linkset: [
      {
        // API HTTP công khai chỉ-đọc — phần còn lại của /api/* là nội bộ (cần đăng nhập).
        anchor: siteUrl('/api/', origin),
        'service-desc': [{ href: siteUrl(AGENT_PATHS.openApi, origin), type: OPENAPI_MEDIA_TYPE }],
        'service-doc': doc,
        status: [{ href: siteUrl(AGENT_PATHS.health, origin), type: 'application/json' }],
      },
      {
        // Máy chủ MCP chỉ-đọc.
        anchor: siteUrl(AGENT_PATHS.mcpEndpoint, origin),
        'service-desc': [
          {
            href: siteUrl(AGENT_PATHS.mcpServerCard, origin),
            type: 'application/mcp-server-card+json',
          },
        ],
        'service-doc': doc,
        status: [{ href: siteUrl(AGENT_PATHS.health, origin), type: 'application/json' }],
      },
    ],
  }
}

// ── OpenAPI 3.1 cho phần API công khai ──────────────────────────────────────────────────────

const PRICE_ENTRY_SCHEMA = {
  type: 'object',
  required: ['priceVnd', 'salePriceVnd', 'saleUntil', 'effectiveVnd'],
  properties: {
    priceVnd: { type: 'integer', description: 'Giá niêm yết (VND)' },
    salePriceVnd: { type: ['integer', 'null'], description: 'Giá khuyến mãi theo lịch (VND)' },
    saleUntil: { type: ['string', 'null'], format: 'date-time' },
    effectiveVnd: { type: 'integer', description: 'Giá đang áp dụng thật (VND)' },
  },
} as const

export function buildOpenApi(origin: string = SITE_ORIGIN) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Đồng Hành Cùng Bạn — API công khai (chỉ-đọc)',
      version: '1.0.0',
      description:
        'CHỈ gồm các điểm cuối công khai, chỉ-đọc, không cần đăng nhập. Phần còn lại của /api/* là API nội bộ của ứng dụng (cần phiên đăng nhập) và không nằm trong đặc tả này.',
    },
    servers: [{ url: origin }],
    paths: {
      [AGENT_PATHS.health]: {
        get: {
          operationId: 'getHealth',
          summary: 'Kiểm tra dịch vụ còn sống',
          responses: {
            '200': {
              description: 'Dịch vụ hoạt động',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['status', 'uptime', 'time'],
                    properties: {
                      status: { type: 'string', enum: ['ok'] },
                      uptime: { type: 'number', description: 'Số giây tiến trình đã chạy' },
                      time: { type: 'string', format: 'date-time' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      [AGENT_PATHS.planPrices]: {
        get: {
          operationId: 'getPlanPrices',
          summary: 'Bảng giá gói VIP hiện hành',
          description: 'Giá tính bằng VND. Giới hạn 30 yêu cầu/phút/IP.',
          responses: {
            '200': {
              description: 'Bảng giá',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['promoPercent', 'promoEndsAt', 'vip'],
                    properties: {
                      promoPercent: {
                        type: ['number', 'null'],
                        description: 'Phần trăm khuyến mãi đang hiệu lực, null nếu không có',
                      },
                      promoEndsAt: { type: ['string', 'null'], format: 'date-time' },
                      vip: {
                        type: 'object',
                        required: ['10day', 'month', 'year'],
                        properties: {
                          '10day': PRICE_ENTRY_SCHEMA,
                          month: PRICE_ENTRY_SCHEMA,
                          year: {
                            ...PRICE_ENTRY_SCHEMA,
                            properties: {
                              ...PRICE_ENTRY_SCHEMA.properties,
                              yearTotals: {
                                type: 'array',
                                items: { type: 'integer' },
                                description: 'Tổng tiền khi mua 1..5 năm liền (VND)',
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            '429': { description: 'Vượt giới hạn tần suất' },
          },
        },
      },
      [AGENT_PATHS.mcpEndpoint]: {
        post: {
          operationId: 'mcp',
          summary: 'Máy chủ MCP chỉ-đọc (Streamable HTTP, JSON-RPC 2.0)',
          description: `${MCP_INSTRUCTIONS} Công cụ: ${listMcpTools()
            .map((t) => t.name)
            .join(', ')}. Mô tả đầy đủ: ${AGENT_PATHS.mcpServerCard}. Giới hạn 60 yêu cầu/phút/IP.`,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['jsonrpc', 'method'],
                  properties: {
                    jsonrpc: { const: '2.0' },
                    id: { type: ['string', 'integer'] },
                    method: {
                      type: 'string',
                      examples: ['initialize', 'tools/list', 'tools/call'],
                    },
                    params: { type: 'object' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Phản hồi JSON-RPC (kể cả lỗi giao thức)',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '202': { description: 'Chỉ có thông báo/phản hồi — không có nội dung trả về' },
            '400': { description: 'Thân yêu cầu không phải JSON hợp lệ' },
            '429': { description: 'Vượt giới hạn tần suất' },
          },
        },
      },
    },
  }
}

// ── Thẻ máy chủ MCP (SEP-1649, bản nháp) ────────────────────────────────────────────────────

export function buildMcpServerCard(origin: string = SITE_ORIGIN) {
  const endpoint = siteUrl(AGENT_PATHS.mcpEndpoint, origin)
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json',
    version: '1.0',
    protocolVersion: MCP_LATEST_PROTOCOL_VERSION,
    serverInfo: { ...MCP_SERVER_INFO },
    description: MCP_INSTRUCTIONS,
    documentationUrl: siteUrl(skillPath(API_DOC_SKILL), origin),
    // SEP-1649 còn là bản nháp và chưa chốt vị trí `endpoint`: khai ở `transport.endpoint` (theo
    // bản nháp) VÀ ở gốc (theo cách trình quét đọc) — cùng một URL, không mâu thuẫn.
    transport: { type: 'streamable-http', endpoint },
    endpoint,
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false },
    tools: listMcpTools().map(({ name, title, description }) => ({ name, title, description })),
  }
}

// ── Chỉ mục agent skills (Agent Skills Discovery RFC v0.2.0) ────────────────────────────────

export const SKILLS_SCHEMA_URI = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json'
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export interface AgentSkill {
  name: string
  description: string
  /** Nguyên bytes của SKILL.md — phục vụ NGUYÊN VĂN để `digest` luôn khớp. */
  body: Buffer
  digest: string
}

/** Đọc `name`/`description` từ frontmatter YAML đơn giản của SKILL.md (mỗi khoá một dòng). */
export function parseSkillFrontmatter(text: string): { name: string; description: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)
  if (!m) return null
  const field = (key: string) => new RegExp(`^${key}:\\s*(.+?)\\s*$`, 'm').exec(m[1] ?? '')?.[1]
  const name = field('name')
  const description = field('description')
  return name && description ? { name, description } : null
}

/**
 * Nạp mọi skill từ thư mục đầu tiên tồn tại trong `dirs`. Thư mục con phải trùng `name` trong
 * frontmatter và theo quy ước đặt tên của Agent Skills; skill sai quy ước bị BỎ (và báo lỗi) —
 * thà thiếu một mục còn hơn công bố mục mà máy khác từ chối cả chỉ mục.
 */
export function loadAgentSkills(dirs: readonly string[]): AgentSkill[] {
  const root = dirs.find((d) => existsSync(d) && statSync(d).isDirectory())
  if (!root) return []
  const skills: AgentSkill[] = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const file = path.join(root, entry.name, 'SKILL.md')
    if (!existsSync(file)) continue
    const body = readFileSync(file)
    const meta = parseSkillFrontmatter(body.toString('utf8'))
    const valid =
      meta !== null &&
      meta.name === entry.name &&
      entry.name.length <= 64 &&
      SKILL_NAME.test(entry.name) &&
      meta.description.length <= 1024
    if (!valid) {
      console.error(`[agentDiscovery] Bỏ skill sai quy ước: ${entry.name}`)
      continue
    }
    skills.push({
      name: meta.name,
      description: meta.description,
      body,
      digest: `sha256:${createHash('sha256').update(body).digest('hex')}`,
    })
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name))
}

export function buildSkillsIndex(skills: readonly AgentSkill[], origin: string = SITE_ORIGIN) {
  return {
    $schema: SKILLS_SCHEMA_URI,
    skills: skills.map((s) => ({
      name: s.name,
      type: 'skill-md',
      description: s.description,
      url: siteUrl(skillPath(s.name), origin),
      digest: s.digest,
    })),
  }
}

// ── Danh mục ARD (Agentic Resource Discovery) ───────────────────────────────────────────────

/** Định danh `urn:air:<publisher>:<name>:<kind>` (ARD v0.91, mục Phụ lục C). */
export const ardId = (name: string, kind: string) =>
  `urn:air:${SITE_PUBLISHER_DOMAIN}:${name}:${kind}`

export function buildAiCatalog(origin: string = SITE_ORIGIN) {
  return {
    specVersion: '1.0', // phiên bản mô hình dữ liệu ai-catalog (không phải phiên bản ARD)
    host: {
      displayName: 'Đồng Hành Cùng Bạn (DHCB)',
      identifier: origin,
    },
    entries: [
      {
        identifier: ardId('dhcb-public', 'server'),
        displayName: 'DHCB — máy chủ MCP công khai chỉ-đọc',
        description:
          'Tìm trang và liệt kê môn học trên nền tảng học tập Đồng Hành Cùng Bạn. Chỉ-đọc, không cần đăng nhập.',
        type: 'application/mcp-server-card+json',
        url: siteUrl(AGENT_PATHS.mcpServerCard, origin),
        representativeQueries: [
          'các môn học có trên Đồng Hành Cùng Bạn',
          'tìm trang luyện nói tiếng Anh với gia sư AI',
          'which subjects can I study on the DHCB learning platform',
          'find the page for learning programming in Vietnamese',
        ],
      },
      {
        identifier: ardId('dhcb-public-api', 'api'),
        displayName: 'DHCB — API HTTP công khai (OpenAPI)',
        description: 'Kiểm tra tình trạng dịch vụ và đọc bảng giá gói VIP. Chỉ-đọc.',
        type: OPENAPI_MEDIA_TYPE,
        url: siteUrl(AGENT_PATHS.openApi, origin),
        representativeQueries: [
          'giá gói VIP của Đồng Hành Cùng Bạn',
          'kiểm tra dịch vụ DHCB còn hoạt động không',
          'DHCB public API health check and pricing',
        ],
      },
      {
        identifier: ardId('dhcb-skills', 'skill'),
        displayName: 'DHCB — skill hướng dẫn học và dùng API',
        description:
          'Chỉ mục các skill: hướng dẫn người dùng chọn môn/trang trên DHCB và cách gọi API/MCP công khai.',
        type: 'application/agent-skills+json',
        url: siteUrl(AGENT_PATHS.skillsIndex, origin),
        representativeQueries: [
          'hướng dẫn bắt đầu học tiếng Anh trên Đồng Hành Cùng Bạn',
          'how to point a learner to the right DHCB subject page',
          'cách gọi MCP của Đồng Hành Cùng Bạn',
        ],
      },
    ],
  }
}

// ── Gắn vào Express ─────────────────────────────────────────────────────────────────────────

export interface AgentDiscoveryOptions {
  /** Host nào là app chính (không phải hub/runner) — Link + Markdown chỉ áp cho host này. */
  appliesToHost: (hostname: string | undefined) => boolean
  /** Thư mục ứng viên chứa `agent-skills/` (bản build trước, nguồn sau). */
  skillsDirs: readonly string[]
  getLlms?: () => LlmsIndex | null
  origin?: string
}

/** Trang HTML (điều hướng) chứ không phải file tĩnh/API: `/` hoặc đường dẫn không có đuôi file. */
function isPagePath(p: string): boolean {
  if (p.startsWith('/api/') || p.startsWith('/.well-known/')) return false
  return p === '/' || path.extname(p) === ''
}

/**
 * Gắn: (1) header Link + Markdown negotiation cho trang HTML, (2) các tài liệu khám phá.
 * PHẢI gọi TRƯỚC `express.static` (để bắt được `/` trước index.html) và TRƯỚC handler 404 của
 * `/.well-known/*` trong server.ts.
 */
export function registerAgentDiscovery(app: express.Express, opts: AgentDiscoveryOptions): void {
  const origin = opts.origin ?? SITE_ORIGIN
  const getLlms = opts.getLlms ?? (() => getLlmsIndex())
  const linkHeader = buildLinkHeader()

  let skills: AgentSkill[] | null = null
  const getSkills = () => (skills ??= loadAgentSkills(opts.skillsDirs))

  // (1a) Link header trên mọi trang HTML của app chính (đúng "homepage" mà trình quét kiểm).
  app.use((req, res, next) => {
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      opts.appliesToHost(req.hostname) &&
      isPagePath(req.path)
    ) {
      res.append('Link', linkHeader)
    }
    next()
  })

  // (1b) `Accept: text/markdown` ở trang chủ → bản Markdown (llms.txt). HTML vẫn là mặc định, nên
  // `Vary: Accept` bắt buộc để cache trung gian không trộn hai biểu diễn. Chỉ trang chủ: các route
  // khác là một app một trang (cùng một khung HTML) — không có "bản Markdown" thật để trả, và trả
  // llms.txt cho trang không liên quan là nói dối về nội dung trang đó.
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path !== '/') return next()
    if (!opts.appliesToHost(req.hostname)) return next()
    res.vary('Accept')
    if (!acceptsMarkdown(req.get('accept'))) return next()
    const llms = getLlms()
    if (!llms) return next() // chưa có llms.txt (chưa build) → rơi về HTML
    res.status(200)
    res.set({
      'Content-Type': 'text/markdown; charset=utf-8',
      'x-markdown-tokens': String(estimateMarkdownTokens(llms.markdown)),
      'Cache-Control': 'no-cache',
    })
    res.send(llms.markdown)
  })

  // (2) Tài liệu khám phá — công khai, CORS mở (`*`) vì chỉ là siêu dữ liệu.
  const sendDoc = (res: express.Response, contentType: string, body: string | Buffer) => {
    res.status(200)
    res.set({
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    })
    res.send(body)
  }
  const jsonDoc = (route: string, contentType: string, build: () => unknown) =>
    app.get(route, (_req, res) => sendDoc(res, contentType, JSON.stringify(build())))

  jsonDoc(AGENT_PATHS.apiCatalog, API_CATALOG_CONTENT_TYPE, () => buildApiCatalog(origin))
  jsonDoc(AGENT_PATHS.openApi, `${OPENAPI_MEDIA_TYPE}; charset=utf-8`, () => buildOpenApi(origin))
  jsonDoc(AGENT_PATHS.mcpServerCard, 'application/json; charset=utf-8', () =>
    buildMcpServerCard(origin),
  )
  jsonDoc(AGENT_PATHS.aiCatalog, 'application/json; charset=utf-8', () => buildAiCatalog(origin))
  jsonDoc(AGENT_PATHS.skillsIndex, 'application/json; charset=utf-8', () =>
    buildSkillsIndex(getSkills(), origin),
  )

  // Phục vụ SKILL.md từ bộ nhớ theo khoá `name` đã nạp (không ghép đường dẫn từ đầu vào người
  // dùng → không thể đi lạc ra ngoài thư mục skill).
  app.get('/.well-known/agent-skills/:name/SKILL.md', (req, res, next) => {
    const skill = getSkills().find((s) => s.name === req.params.name)
    if (!skill) return next() // rơi xuống 404 của /.well-known/*
    sendDoc(res, 'text/markdown; charset=utf-8', skill.body)
  })
}
