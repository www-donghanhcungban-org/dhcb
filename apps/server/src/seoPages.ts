// seoPages.ts — Chèn siêu dữ liệu ĐÚNG THEO TRANG vào index.html trước khi trả về.
//
// VÌ SAO: app một trang trả cùng một HTML cho mọi đường dẫn — tiêu đề, mô tả, canonical đều của
// trang chủ, kèm bản dựng sẵn trang chủ. Bot không chạy JavaScript (phần lớn bot tìm kiếm AI) vì
// thế coi mọi trang là bản sao trang chủ. Module này chỉ sửa phần tĩnh; người dùng vẫn thấy React.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { isKnownAppPath } from './appRoutes.js'
import {
  buildSeoPages,
  ENGLISH,
  isPrivatePath,
  pageKey,
  PROGRAMMING,
  type SeoPage,
  type StorySummary,
} from './seoContent.js'
import { siteUrl } from './siteOrigin.js'

const WORD_PREFIX = `${ENGLISH}/tu-dien/`
const SITE_NAME = 'Đồng Hành Cùng Bạn'
// Tiền tố mà đường dẫn con PHẢI có trong sổ trang — không có nghĩa là nội dung không tồn tại.
const CONTENT_PREFIXES = ['bai-hoc', 'bac', 'khoa-hoc', 'huong'].map((s) => `${PROGRAMMING}/${s}/`)
const STORY_PREFIX = `${ENGLISH}/truyen/`

export interface WordEntry {
  word: string
  vi: string
  ex_en?: string
  ex_vi?: string
  ipa_en?: string
  level?: string
  base?: string
}

export interface SiteData {
  words: Map<string, WordEntry>
  pages: Map<string, SeoPage>
  /** Đã nạp danh sách truyện chưa — chưa thì không được kết luận "truyện không tồn tại". */
  hasStories: boolean
}

export function wordPagePath(word: string): string {
  return WORD_PREFIX + encodeURIComponent(word)
}

/** Đọc từ điển, khoá là từ viết thường; trùng từ thì giữ mục đầu (giống trang WordDetail). */
export function loadDictionaryWords(dir: string): Map<string, WordEntry> {
  const words = new Map<string, WordEntry>()
  if (!existsSync(dir)) return words
  const chunks = readdirSync(dir)
    .filter((f) => /^chunk-\d+\.json$/.test(f))
    .sort()
  for (const file of chunks) {
    for (const e of JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as WordEntry[]) {
      const key = e.word.toLowerCase()
      if (!words.has(key)) words.set(key, e)
    }
  }
  return words
}

export function loadStories(file: string): StorySummary[] {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as StorySummary[]) : []
}

/** Nạp mọi dữ liệu trang từ một thư mục `data/` (bản build hoặc `public/`). */
export function loadSiteData(dataDir: string): SiteData {
  const stories = loadStories(path.join(dataDir, 'stories/index.json'))
  return {
    words: loadDictionaryWords(path.join(dataDir, 'dictionary')),
    pages: buildSeoPages(stories),
    hasStories: stories.length > 0,
  }
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!)

// Trả lời thẳng câu hỏi "<từ> nghĩa là gì" ngay câu đầu (answer-first).
function wordAnswer(e: WordEntry): string {
  const ipa = e.ipa_en ? ` ${e.ipa_en}` : ''
  const level = e.level ? ` Trình độ CEFR ${e.level}.` : ''
  const example = e.ex_en ? ` Ví dụ: "${e.ex_en}" — ${e.ex_vi ?? ''}` : ''
  return `"${e.word}"${ipa} nghĩa là: ${e.vi}.${level}${example}`.trim()
}

// Luôn thay bằng HÀM: chuỗi thay thế sẽ diễn giải `$&` nằm trong dữ liệu.
function setContent(html: string, attr: string, value: string): string {
  const re = new RegExp(`(<meta\\s+${attr}\\s+content=")[^"]*(")`)
  return html.replace(re, (_m, a: string, b: string) => a + esc(value) + b)
}

/** Bỏ phần chỉ đúng với trang chủ: bản dựng sẵn và FAQ schema. */
function stripHomeOnly(html: string): string {
  const start = html.indexOf('<div id="guest-prerender">')
  const end = html.indexOf('<div id="root">')
  const out = start >= 0 && end > start ? html.slice(0, start) + html.slice(end) : html
  return out.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, (block) =>
    block.includes('"FAQPage"') ? '' : block,
  )
}

function linkList(links: SeoPage['links']): string {
  if (!links?.length) return ''
  const items = links.map((l) => `<li><a href="${esc(l.path)}">${esc(l.title)}</a></li>`)
  return `<ul>${items.join('')}</ul>`
}

export interface RenderedPage {
  status: 200 | 404
  html: string
}

export type PageResponse = { status: 301; location: string } | RenderedPage

/**
 * Bộ dựng trang cho server: đọc index.html + dữ liệu MỘT lần lúc khởi động (deploy xong PM2 khởi
 * động lại), nên request không chạm đĩa. Trả `undefined` khi chưa có bản build — server.ts gửi
 * file như cũ.
 */
export function createPageRenderer(distDir: string) {
  const file = path.join(distDir, 'index.html')
  const cache = existsSync(file)
    ? { html: readFileSync(file, 'utf8'), data: loadSiteData(path.join(distDir, 'data')) }
    : undefined
  return (pathname: string): PageResponse | undefined => {
    // URL từ điển đời cũ đã phát hành: chuyển hướng thật để công cụ tìm kiếm dồn về một URL.
    const legacy = /^\/tu-vung\/([^/]+)\/?$/.exec(pathname)
    if (legacy) return { status: 301, location: WORD_PREFIX + legacy[1] }
    return cache && renderPage(cache.html, pathname, cache.data)
  }
}

export function renderPage(indexHtml: string, pathname: string, data: SiteData): RenderedPage {
  if (pathname === '/') return { status: 200, html: indexHtml }
  const clean = pathname.replace(/\/+$/, '')

  let status: RenderedPage['status'] = 200
  let meta: { title: string; description: string } | undefined
  let body = ''
  let canonicalPath = clean

  if (clean.startsWith(WORD_PREFIX)) {
    let entry: WordEntry | undefined
    try {
      entry = data.words.get(decodeURIComponent(clean.slice(WORD_PREFIX.length)).toLowerCase())
    } catch {
      entry = undefined // mã hoá phần trăm hỏng → coi như không có từ
    }
    if (entry) {
      const answer = wordAnswer(entry)
      meta = { title: `${entry.word} nghĩa là gì? Phiên âm và ví dụ`, description: answer }
      body = `<h1>${esc(entry.word)} nghĩa là gì?</h1><p>${esc(answer)}</p>`
      canonicalPath = wordPagePath(entry.word)
    } else if (data.words.size > 0) {
      status = 404 // tránh "soft 404": từ không tồn tại mà trả 200
    }
  } else {
    const found = data.pages.get(pageKey(clean))
    if (found) {
      meta = found
      body = `<h1>${esc(found.title)}</h1><p>${esc(found.description)}</p>${linkList(found.links)}`
      canonicalPath = found.path
    } else if (
      CONTENT_PREFIXES.some((p) => clean.startsWith(p)) ||
      (data.hasStories && clean.startsWith(STORY_PREFIX))
    ) {
      status = 404
    } else if (!isKnownAppPath(clean)) {
      status = 404
    }
  }

  const url = siteUrl(canonicalPath || '/')
  let html = stripHomeOnly(indexHtml).replace(
    /(<link rel="canonical" href=")[^"]*(")/,
    (_m, a: string, b: string) => a + esc(url) + b,
  )
  html = setContent(html, 'property="og:url"', url)
  if (isPrivatePath(clean) || status === 404) {
    html = setContent(html, 'name="robots"', 'noindex, follow')
  }
  if (meta) {
    const title = `${meta.title} | ${SITE_NAME}`
    html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    html = setContent(html, 'name="description"', meta.description)
    html = setContent(html, 'property="og:title"', title)
    html = setContent(html, 'property="og:description"', meta.description)
    html = setContent(html, 'name="twitter:title"', title)
    html = setContent(html, 'name="twitter:description"', meta.description)
  }
  if (body) {
    // <noscript>: đọc được với bot không chạy JS, không đổi giao diện người dùng.
    html = html.replace(
      '<div id="root">',
      () => `<noscript><main>${body}</main></noscript><div id="root">`,
    )
  }
  return { status, html }
}
