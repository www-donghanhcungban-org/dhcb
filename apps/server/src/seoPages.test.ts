import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSeoPages } from './seoContent.js'
import { createPageRenderer, renderPage as render, type WordEntry } from './seoPages.js'

const SEO_PAGES = buildSeoPages([{ id: 'ft-x', titleEn: 'The Fox', titleVi: 'Cáo', level: 'A2' }])
const renderPage = (html: string, pathname: string, words: Map<string, WordEntry>) =>
  render(html, pathname, { words, pages: SEO_PAGES, hasStories: true })

// index.html THẬT — khuôn thẻ đổi mà bộ thay thế không theo kịp thì test đỏ.
const INDEX = readFileSync(path.resolve(__dirname, '../../dhcb/index.html'), 'utf8').replace(
  '<div id="root"></div>',
  '<div id="guest-prerender"><div><h1>Trang chủ dựng sẵn</h1></div></div><div id="root"></div>',
)
const WORDS = new Map<string, WordEntry>([
  [
    'apple',
    { word: 'apple', vi: 'quả táo', ex_en: 'An apple.', ex_vi: 'Một quả táo.', level: 'A1' },
  ],
  ['x<y', { word: 'x<y', vi: '"$&" <script>' }],
])
const WWW = 'https://www.donghanhcungban.org'
const DICT = '/goc-hoc-tap/english/tu-dien'
const canonicalOf = (html: string) => /rel="canonical" href="([^"]*)"/.exec(html)?.[1]

describe('renderPage', () => {
  it.each([
    ['/quyen-rieng-tu', 'Chính sách quyền riêng tư'],
    ['/dieu-khoan', 'Điều khoản sử dụng'],
  ])('đặt tiêu đề riêng cho %s trước khi chạy JavaScript', (url, name) => {
    const { status, html } = renderPage(INDEX, url, WORDS)
    expect(status).toBe(200)
    expect(html.match(/<title>[^<]*<\/title>/g)).toEqual([
      `<title>${name} | Đồng Hành Cùng Bạn</title>`,
    ])
    expect(canonicalOf(html)).toBe(WWW + url)
  })

  it('trang chủ giữ nguyên', () => {
    expect(renderPage(INDEX, '/', WORDS)).toEqual({ status: 200, html: INDEX })
  })

  it('trang từ: tiêu đề, canonical, câu trả lời trực tiếp; bỏ phần của trang chủ', () => {
    const { status, html } = renderPage(INDEX, `${DICT}/Apple`, WORDS)
    expect(status).toBe(200)
    expect(html).toContain(
      '<title>apple nghĩa là gì? Phiên âm và ví dụ | Đồng Hành Cùng Bạn</title>',
    )
    expect(canonicalOf(html)).toBe(`${WWW}${DICT}/apple`)
    expect(html).toContain('<h1>apple nghĩa là gì?</h1>')
    expect(html).toContain('nghĩa là: quả táo.')
    expect(html).not.toContain('Trang chủ dựng sẵn')
    expect(html).not.toContain('"FAQPage"')
    expect(html).not.toContain('hreflang="en"')
    expect(html).toMatch(/name="robots"\s+content="index, follow"/)
    expect(html).toContain('<div id="root"></div>')
  })

  it('trang công khai: mô tả riêng', () => {
    const { html } = renderPage(INDEX, '/goc-hoc-tap/english/luyen-viet/', WORDS)
    expect(html).toContain('<title>Luyện viết tiếng Anh và chấm điểm | Đồng Hành Cùng Bạn</title>')
    expect(canonicalOf(html)).toBe(`${WWW}/goc-hoc-tap/english/luyen-viet`)
    expect(html).toMatch(/name="description"\s+content="AI chấm bài viết/)
  })

  it('trang khác: chỉ canonical theo đường dẫn', () => {
    const { html } = renderPage(INDEX, '/ghi-chu', WORDS)
    expect(canonicalOf(html)).toBe(`${WWW}/ghi-chu`)
    expect(html).not.toContain('<noscript><main>')
  })

  it('địa chỉ bịa → 404 và noindex, trang thật của app giữ 200', () => {
    const made = renderPage(INDEX, '/khong-co-trang-nay', WORDS)
    expect(made.status).toBe(404)
    expect(made.html).toMatch(/content="noindex, follow"/)
    expect(renderPage(INDEX, '/uu-dai', WORDS).status).toBe(200)
  })

  it('trang riêng tư gắn noindex', () => {
    expect(renderPage(INDEX, '/tien-do', WORDS).html).toMatch(/content="noindex, follow"/)
  })

  it('truyện thiếu mô tả trên URL vẫn ra canonical đủ, trang mục có liên kết', () => {
    const story = renderPage(INDEX, '/goc-hoc-tap/english/truyen/ft-x', WORDS).html
    expect(canonicalOf(story)).toBe(`${WWW}/goc-hoc-tap/english/truyen/ft-x--the-fox`)
    const list = renderPage(INDEX, '/goc-hoc-tap/english/truyen', WORDS).html
    expect(list).toContain('<a href="/goc-hoc-tap/english/truyen/ft-x--the-fox">')
  })

  it('nội dung không tồn tại → 404 và noindex', () => {
    for (const url of [
      '/goc-hoc-tap/programming/bai-hoc/khong-co',
      '/goc-hoc-tap/english/truyen/x',
    ]) {
      const res = renderPage(INDEX, url, WORDS)
      expect(res.status).toBe(404)
      expect(res.html).toMatch(/content="noindex, follow"/)
    }
  })

  it('từ không tồn tại hoặc mã hoá hỏng → 404', () => {
    expect(renderPage(INDEX, `${DICT}/khongco`, WORDS).status).toBe(404)
    expect(renderPage(INDEX, `${DICT}/%E0%A4%A`, WORDS).status).toBe(404)
  })

  it('chưa nạp được từ điển thì không trả 404 oan', () => {
    expect(renderPage(INDEX, `${DICT}/apple`, new Map()).status).toBe(200)
  })

  it('escape dữ liệu và đường dẫn', () => {
    const word = renderPage(INDEX, `${DICT}/x%3Cy`, WORDS).html
    expect(word).toContain('&quot;$&amp;&quot; &lt;script&gt;')
    const other = renderPage(INDEX, '/a"><script>alert(1)</script>', WORDS).html
    expect(other).not.toContain('<script>alert(1)')
  })
})

describe('createPageRenderer', () => {
  const root = path.resolve(__dirname, '../../dhcb')

  it('chuyển hướng URL từ điển cũ, giữ nguyên mã hoá', () => {
    expect(createPageRenderer(root)('/tu-vung/ice%20cream')).toEqual({
      status: 301,
      location: `${DICT}/ice%20cream`,
    })
  })

  it('chưa có bản build thì nhường server gửi file', () => {
    expect(createPageRenderer(path.join(root, 'khong-co'))('/ghi-chu')).toBeUndefined()
  })

  it('đọc index.html từ thư mục build', () => {
    expect(createPageRenderer(root)('/ghi-chu')).toMatchObject({ status: 200 })
  })
})
