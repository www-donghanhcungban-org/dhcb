// Canh hai sitemap: từng trỏ 100% vào tên miền không phân giải được, rồi từng liệt kê trang phải
// đăng nhập và thiếu toàn bộ bài học — mà không cổng nào đỏ.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isPrivatePath } from '../apps/server/src/seoContent.js'
import { buildSitemaps, PAGES_FILE, WORDS_FILE } from './gen-sitemaps.js'

const ORIGIN = 'https://www.donghanhcungban.org'
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]!)

describe('sitemap', () => {
  const pages = readFileSync(PAGES_FILE, 'utf8')
  const words = readFileSync(WORDS_FILE, 'utf8')

  it('đúng tên miền, không trang riêng tư', () => {
    const all = [...locs(pages), ...locs(words)]
    expect(all.filter((l) => !l.startsWith(`${ORIGIN}/`))).toEqual([])
    expect(locs(pages).filter((l) => isPrivatePath(l.slice(ORIGIN.length)))).toEqual([])
    expect(locs(words).length).toBeGreaterThan(1000)
  })

  it('khớp nội dung hiện tại (chạy `npm run gen:sitemaps` nếu đỏ)', () => {
    const built = buildSitemaps()
    expect(pages === built.pages).toBe(true)
    expect(words === built.words).toBe(true)
  })
})
