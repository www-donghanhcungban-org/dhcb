// seoPages.ts — Chèn siêu dữ liệu ĐÚNG THEO TRANG vào index.html trước khi trả về.
//
// VÌ SAO: app một trang trả cùng một HTML cho mọi đường dẫn — tiêu đề, mô tả, canonical đều của
// trang chủ, kèm bản dựng sẵn trang chủ. Bot không chạy JavaScript (phần lớn bot tìm kiếm AI) vì
// thế coi mọi trang là bản sao trang chủ. Module này chỉ sửa phần tĩnh; người dùng vẫn thấy React.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { siteUrl } from './siteOrigin.js'

const ENGLISH = '/goc-hoc-tap/english'
const WORD_PREFIX = `${ENGLISH}/tu-dien/`
const SITE_NAME = 'Đồng Hành Cùng Bạn'

export interface WordEntry {
  word: string
  vi: string
  ex_en?: string
  ex_vi?: string
  ipa_en?: string
  level?: string
  base?: string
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

// Trang công khai có trong sitemap.xml/llms.txt. Mô tả bám đúng llms.txt — không hứa thêm.
const PAGES: Record<string, { title: string; description: string }> = {
  [ENGLISH]: {
    title: 'Học tiếng Anh với gia sư AI',
    description:
      'Lộ trình CEFR A1–C2, luyện nói, viết, nghe và từ điển. AI sửa lỗi và giải thích bằng tiếng Việt.',
  },
  [`${ENGLISH}/lo-trinh`]: {
    title: 'Lộ trình tiếng Anh CEFR A1–C2',
    description: 'Học tiếng Anh theo sáu bậc CEFR: A1, A2, B1, B2, C1, C2.',
  },
  [`${ENGLISH}/tro-truyen`]: {
    title: 'Trò chuyện tiếng Anh với gia sư AI',
    description:
      'Hội thoại tiếng Anh, sửa lỗi kèm giải thích tiếng Việt, chấm điểm kiểu IELTS Speaking cuối phiên.',
  },
  [`${ENGLISH}/luyen-noi`]: {
    title: 'Luyện nói tiếng Anh song ngữ',
    description: 'Bạn nói, AI trả lời bằng giọng tiếng Anh chuẩn và sửa lỗi bằng giọng tiếng Việt.',
  },
  [`${ENGLISH}/luyen-viet`]: {
    title: 'Luyện viết tiếng Anh và chấm điểm',
    description: 'AI chấm bài viết kiểu IELTS, chỉ lỗi và ước lượng band.',
  },
  [`${ENGLISH}/tu-dien`]: {
    title: 'Từ điển Anh – Việt kèm phát âm',
    description: 'Tra từ Anh – Việt có phiên âm, phát âm, trình độ CEFR và ví dụ song ngữ.',
  },
  [`${ENGLISH}/bai-hoc`]: {
    title: 'Bài học ngữ pháp và từ vựng tiếng Anh',
    description: 'Bài học ngữ pháp và từ vựng tiếng Anh theo trình độ.',
  },
  [`${ENGLISH}/cau-thong-dung`]: {
    title: 'Câu tiếng Anh thông dụng',
    description: 'Mẫu câu giao tiếp tiếng Anh hằng ngày.',
  },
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

/** Bỏ phần chỉ đúng với trang chủ: bản dựng sẵn, FAQ schema, hreflang. */
function stripHomeOnly(html: string): string {
  const start = html.indexOf('<div id="guest-prerender">')
  const end = html.indexOf('<div id="root">')
  const out = start >= 0 && end > start ? html.slice(0, start) + html.slice(end) : html
  return out
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, (block) =>
      block.includes('"FAQPage"') ? '' : block,
    )
    .replace(/<link\s+rel="alternate"\s+hreflang="[^"]*"\s+href="[^"]*"\s*\/?>/g, '')
}

export interface RenderedPage {
  status: 200 | 404
  html: string
}

export type PageResponse = { status: 301; location: string } | RenderedPage

/**
 * Bộ dựng trang cho server: đọc index.html + từ điển MỘT lần (deploy xong PM2 khởi động lại).
 * Trả `undefined` khi chưa có bản build — server.ts gửi file như cũ.
 */
export function createPageRenderer(distDir: string) {
  let cache: { html: string; words: Map<string, WordEntry> } | undefined
  return (pathname: string): PageResponse | undefined => {
    // URL từ điển đời cũ đã phát hành: chuyển hướng thật để công cụ tìm kiếm dồn về một URL.
    const legacy = /^\/tu-vung\/([^/]+)\/?$/.exec(pathname)
    if (legacy) return { status: 301, location: WORD_PREFIX + legacy[1] }
    if (!cache) {
      const file = path.join(distDir, 'index.html')
      if (!existsSync(file)) return undefined
      cache = {
        html: readFileSync(file, 'utf8'),
        words: loadDictionaryWords(path.join(distDir, 'data/dictionary')),
      }
    }
    return renderPage(cache.html, pathname, cache.words)
  }
}

export function renderPage(
  indexHtml: string,
  pathname: string,
  words: Map<string, WordEntry>,
): RenderedPage {
  if (pathname === '/') return { status: 200, html: indexHtml }
  const clean = pathname.replace(/\/+$/, '')

  let status: RenderedPage['status'] = 200
  let meta = PAGES[clean]
  let body = meta ? `<h1>${esc(meta.title)}</h1><p>${esc(meta.description)}</p>` : ''
  let canonicalPath = clean

  if (clean.startsWith(WORD_PREFIX)) {
    let entry: WordEntry | undefined
    try {
      entry = words.get(decodeURIComponent(clean.slice(WORD_PREFIX.length)).toLowerCase())
    } catch {
      entry = undefined // mã hoá phần trăm hỏng → coi như không có từ
    }
    if (entry) {
      const answer = wordAnswer(entry)
      meta = { title: `${entry.word} nghĩa là gì? Phiên âm và ví dụ`, description: answer }
      body = `<h1>${esc(entry.word)} nghĩa là gì?</h1><p>${esc(answer)}</p>`
      canonicalPath = wordPagePath(entry.word)
    } else if (words.size > 0) {
      status = 404 // tránh "soft 404": từ không tồn tại mà trả 200
    }
  }

  const url = siteUrl(canonicalPath || '/')
  let html = stripHomeOnly(indexHtml).replace(
    /(<link rel="canonical" href=")[^"]*(")/,
    (_m, a: string, b: string) => a + esc(url) + b,
  )
  html = setContent(html, 'property="og:url"', url)
  if (meta) {
    const title = `${meta.title} | ${SITE_NAME}`
    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`)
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
