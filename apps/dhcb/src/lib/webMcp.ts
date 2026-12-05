// webMcp.ts — WebMCP (https://webmachinelearning.github.io/webmcp/): để tác tử AI TRONG TRÌNH
// DUYỆT (trợ lý của trình duyệt, tiện ích) gọi các hành động chính của site như công cụ có cấu
// trúc thay vì phải "nhìn màn hình rồi bấm".
//
// PHẠM VI CÓ CHỦ ĐÍCH — chỉ ĐỌC và ĐIỀU HƯỚNG:
//   · không công cụ nào gọi AI, đăng nhập, ghi dữ liệu hay đụng tiền (AGENTS.md: AI không tự đổi
//     trạng thái thẩm quyền; mọi lệnh gọi AI phải đếm lượt — ở đây không có lệnh nào)
//   · điều hướng chỉ tới route CÔNG KHAI đã liệt kê cứng; mã môn phải có trong sổ môn học
// Công cụ ghi/đăng nhập nếu sau này cần thì phải có đặc tả riêng.
//
// Module này được NẠP ĐỘNG bởi components/WebMcpTools.tsx và CHỈ khi trình duyệt có WebMCP —
// trình duyệt thường không tải thêm byte nào (đừng import tĩnh nó vào bundle khởi động).

import { z } from 'zod'
import { listSupportedSubjects } from '@dhcb/core-learner/subjectRegistry'
import { subjectHomePath } from '@dhcb/core-learner/subjectHome'
import { ENGLISH_PREFIX } from './englishRoutes'

// ── Kiểu của API WebMCP (khai tối thiểu phần ta dùng; chưa có trong lib.dom) ──────────────
export interface WebMcpToolResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

export interface WebMcpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  annotations?: { readOnlyHint?: boolean }
  execute: (args: Record<string, unknown>) => Promise<WebMcpToolResult>
}

export interface WebMcpContext {
  /** Bản nháp: trả Promise; bản cũ trả void — xử lý cả hai. */
  registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => unknown
}

/**
 * Lấy ngữ cảnh WebMCP. Bản mới gắn ở `document.modelContext`; bản Chrome cũ ở
 * `navigator.modelContext` — kiểm `document` trước, rồi mới lùi về `navigator`.
 */
export function getModelContext(
  doc: Document | undefined = typeof document === 'undefined' ? undefined : document,
  nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): WebMcpContext | null {
  const fromDoc = (doc as unknown as { modelContext?: WebMcpContext } | undefined)?.modelContext
  if (fromDoc && typeof fromDoc.registerTool === 'function') return fromDoc
  const fromNav = (nav as unknown as { modelContext?: WebMcpContext } | undefined)?.modelContext
  if (fromNav && typeof fromNav.registerTool === 'function') return fromNav
  return null
}

// ── Trang công khai cho công cụ `open_page` — bảng cứng, không nhận đường dẫn tự do ──────────
export const WEBMCP_PAGES = {
  home: { path: '/', label: 'Trang chủ' },
  start: { path: '/bat-dau', label: 'Bắt đầu theo ý định (chọn việc muốn làm)' },
  about: { path: '/gioi-thieu', label: 'Giới thiệu ứng dụng' },
  subjects: { path: '/goc-hoc-tap', label: 'Góc học tập — tất cả các môn' },
  review: { path: '/goc-hoc-tap/on-tap', label: 'Ôn tập theo lịch lặp lại ngắt quãng' },
  notes: { path: '/ghi-chu', label: 'Ghi chú' },
  companion: { path: '/ban-dong-hanh', label: 'Bạn Đồng Hành (cần tài khoản)' },
  login: { path: '/login', label: 'Đăng nhập / đăng ký' },
} as const

type PageKey = keyof typeof WEBMCP_PAGES
const PAGE_KEYS = Object.keys(WEBMCP_PAGES) as [PageKey, ...PageKey[]]

// Từ tiếng Anh dạng thường gặp: chữ, khoảng trắng, gạch nối, dấu nháy. Chặn `/`, `?`, `#`, `..`
// để một từ không thể trở thành đường dẫn khác.
const WORD = /^[\p{L}][\p{L}\p{M}' -]{0,59}$/u

const ok = (text: string): WebMcpToolResult => ({ content: [{ type: 'text', text }] })
const fail = (text: string): WebMcpToolResult => ({
  content: [{ type: 'text', text }],
  isError: true,
})

/** Dựng danh sách công cụ. `navigate` do React Router cấp (đã bọc để gọi được từ ngoài cây React). */
export function buildWebMcpTools(navigate: (to: string) => void): WebMcpTool[] {
  const subjectIds = listSupportedSubjects().map((s) => s.id)
  const readOnly = { readOnlyHint: true }

  const OpenSubject = z.object({ subject_id: z.string() })
  const OpenPage = z.object({ page: z.enum(PAGE_KEYS) })
  const LookupWord = z.object({ word: z.string().trim() })

  return [
    {
      name: 'list_subjects',
      description:
        'Liệt kê các môn học trên Đồng Hành Cùng Bạn (mã môn, tên, mô tả, đường dẫn). Chỉ đọc.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: readOnly,
      execute: async () =>
        ok(
          JSON.stringify(
            listSupportedSubjects().map((s) => ({
              id: s.id,
              label: s.label,
              description: s.description,
              path: subjectHomePath(s.id),
            })),
          ),
        ),
    },
    {
      name: 'open_subject',
      description:
        'Mở trang của một môn học (Tiếng Anh, Lập trình, Toán, Vật lí, Hoá học, Sinh học) cho người dùng.',
      inputSchema: {
        type: 'object',
        properties: {
          subject_id: {
            type: 'string',
            enum: subjectIds,
            description: 'Mã môn, lấy từ công cụ list_subjects',
          },
        },
        required: ['subject_id'],
        additionalProperties: false,
      },
      annotations: readOnly,
      execute: async (args) => {
        const p = OpenSubject.safeParse(args)
        if (!p.success || !subjectIds.includes(p.data.subject_id)) {
          return fail(`Mã môn không hợp lệ. Dùng một trong: ${subjectIds.join(', ')}`)
        }
        const to = subjectHomePath(p.data.subject_id)
        navigate(to)
        return ok(`Đã mở ${to}`)
      },
    },
    {
      name: 'open_page',
      description:
        'Mở một trang công khai của site: trang chủ, bắt đầu theo ý định, giới thiệu, Góc học tập, ôn tập, ghi chú, Bạn Đồng Hành, đăng nhập.',
      inputSchema: {
        type: 'object',
        properties: {
          page: {
            type: 'string',
            enum: PAGE_KEYS,
            description: PAGE_KEYS.map((k) => `${k}: ${WEBMCP_PAGES[k].label}`).join('; '),
          },
        },
        required: ['page'],
        additionalProperties: false,
      },
      annotations: readOnly,
      execute: async (args) => {
        const p = OpenPage.safeParse(args)
        if (!p.success) return fail(`Trang không hợp lệ. Dùng một trong: ${PAGE_KEYS.join(', ')}`)
        const { path } = WEBMCP_PAGES[p.data.page]
        navigate(path)
        return ok(`Đã mở ${path}`)
      },
    },
    {
      name: 'lookup_word',
      description:
        'Tra một từ tiếng Anh trong từ điển Anh – Việt của DHCB (nghĩa, phát âm, ví dụ) — mở trang chi tiết từ đó.',
      inputSchema: {
        type: 'object',
        properties: {
          word: { type: 'string', description: 'Từ tiếng Anh cần tra, ví dụ "improve"' },
        },
        required: ['word'],
        additionalProperties: false,
      },
      annotations: readOnly,
      execute: async (args) => {
        const p = LookupWord.safeParse(args)
        if (!p.success || !WORD.test(p.data.word)) {
          return fail(
            'Từ không hợp lệ: chỉ chữ cái, khoảng trắng, gạch nối hoặc dấu nháy (tối đa 60 ký tự).',
          )
        }
        const to = `${ENGLISH_PREFIX}/tu-dien/${encodeURIComponent(p.data.word.toLowerCase())}`
        navigate(to)
        return ok(`Đã mở ${to}`)
      },
    },
  ]
}

/**
 * Đăng ký toàn bộ công cụ. `signal` hủy là gỡ đăng ký (WebMCP: `registerTool(tool, { signal })`).
 * Trả số công cụ đã gửi đăng ký; lỗi của MỘT công cụ không cản các công cụ còn lại.
 */
export function registerWebMcpTools(
  context: WebMcpContext,
  navigate: (to: string) => void,
  signal: AbortSignal,
): number {
  const tools = buildWebMcpTools(navigate)
  for (const tool of tools) {
    try {
      // Bản nháp trả Promise, bản cũ trả void; `Promise.resolve` gói cả hai để bắt lỗi bất đồng bộ.
      Promise.resolve(context.registerTool(tool, { signal })).catch((err: unknown) => {
        console.warn(`[webmcp] Không đăng ký được công cụ ${tool.name}:`, err)
      })
    } catch (err) {
      console.warn(`[webmcp] Không đăng ký được công cụ ${tool.name}:`, err)
    }
  }
  return tools.length
}
