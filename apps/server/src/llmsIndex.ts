// llmsIndex.ts — Đọc và phân tích `llms.txt` (apps/dhcb/public/llms.txt) làm MỘT nguồn sự thật
// cho mọi thứ "dành cho tác tử AI" phải nói về nội dung site:
//   · trả bản Markdown của trang chủ khi client gửi `Accept: text/markdown` (agentDiscovery.ts)
//   · công cụ MCP `get_site_overview` / `search_site` (api/platform/mcp.ts)
// Dùng chung một file nghĩa là danh sách trang mà tác tử thấy KHÔNG THỂ lệch với llms.txt —
// không có bản sao thứ hai để quên cập nhật.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export interface LlmsEntry {
  title: string
  url: string
  description: string
  /** Tiêu đề `##` chứa liên kết này (vd "Môn Tiếng Anh"). */
  section: string
}

export interface LlmsIndex {
  /** Nguyên văn llms.txt (Markdown) — đúng thứ trả cho `Accept: text/markdown`. */
  markdown: string
  entries: LlmsEntry[]
}

// `- [Tiêu đề](https://…): mô tả` — mô tả là phần tuỳ chọn theo llmstxt.org.
const LINK_LINE = /^\s*[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?::\s*(.*))?$/

/** Tách llms.txt thành các mục liên kết. Dòng không khớp khuôn bị bỏ qua (không ném lỗi). */
export function parseLlmsTxt(markdown: string): LlmsIndex {
  const entries: LlmsEntry[] = []
  let section = ''
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line)
    if (heading) {
      section = heading[1] ?? ''
      continue
    }
    const m = LINK_LINE.exec(line)
    if (m) {
      entries.push({
        title: m[1] ?? '',
        url: m[2] ?? '',
        description: (m[3] ?? '').trim(),
        section,
      })
    }
  }
  return { markdown, entries }
}

/** Bỏ dấu + hạ chữ thường để "tieng anh" khớp "Tiếng Anh". `đ` không phân rã nên đổi tay. */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase()
}

/**
 * Tìm trong danh sách trang theo từ khoá. Mỗi từ của truy vấn phải xuất hiện (OR → điểm):
 * khớp tiêu đề nặng hơn khớp mô tả/mục. Trả tối đa `limit` kết quả, điểm cao trước; điểm hoà giữ
 * thứ tự trong llms.txt (sort của JS ổn định).
 */
export function searchLlmsEntries(entries: LlmsEntry[], query: string, limit = 5): LlmsEntry[] {
  const words = foldText(query)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2)
  if (words.length === 0) return []
  const scored = entries
    .map((entry) => {
      const title = foldText(entry.title)
      const rest = foldText(`${entry.description} ${entry.section}`)
      let score = 0
      for (const w of words) {
        if (title.includes(w)) score += 3
        else if (rest.includes(w)) score += 1
      }
      return { entry, score }
    })
    .filter((x) => x.score > 0)
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, Math.max(1, limit)).map((x) => x.entry)
}

/**
 * Đọc llms.txt từ các thư mục ứng viên theo thứ tự (bản build `dist/` trước, rồi nguồn
 * `apps/dhcb/public/` để dev chưa build vẫn chạy). Trả null nếu không thư mục nào có file —
 * người gọi phải xử lý, KHÔNG được bịa nội dung thay thế.
 */
export function readLlmsIndex(dirs: readonly string[]): LlmsIndex | null {
  for (const dir of dirs) {
    const file = path.join(dir, 'llms.txt')
    if (existsSync(file)) return parseLlmsTxt(readFileSync(file, 'utf8'))
  }
  return null
}

/** Hai thư mục ứng viên chuẩn của server (cwd = gốc repo, như mọi chỗ khác trong server.ts). */
export function defaultLlmsDirs(cwd = process.cwd()): string[] {
  return [path.join(cwd, 'dist'), path.join(cwd, 'apps', 'dhcb', 'public')]
}

let cached: { index: LlmsIndex | null; at: number } | null = null
const CACHE_MS = 5 * 60 * 1000
const MISS_CACHE_MS = 10 * 1000 // không thấy file: thử lại sớm (chờ build xong)

/**
 * Bản có nhớ tạm 5 phút cho đường nóng (mỗi request trang chủ của tác tử). Deploy mới thì PM2
 * khởi động lại nên bộ nhớ tạm tự mất; 5 phút chỉ che trường hợp sửa file tại chỗ.
 * Kết quả "không thấy file" chỉ nhớ 10 giây để file xuất hiện sau (build xong) được nhận ra.
 */
export function getLlmsIndex(
  dirs: readonly string[] = defaultLlmsDirs(),
  now = Date.now(),
): LlmsIndex | null {
  if (cached && now - cached.at < (cached.index ? CACHE_MS : MISS_CACHE_MS)) return cached.index
  const index = readLlmsIndex(dirs)
  cached = { index, at: now }
  return index
}

/** Chỉ để test: xoá bộ nhớ tạm. */
export function resetLlmsIndexCache(): void {
  cached = null
}
