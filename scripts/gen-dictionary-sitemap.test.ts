// Canh sitemap từ vựng: từng trỏ 100% vào tên miền `.com` không phân giải được + đường dẫn cũ
// `/tu-vung/` suốt nhiều tháng mà không cổng nào đỏ.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildWordSitemap, OUT_FILE } from './gen-dictionary-sitemap.js'

const stripDates = (xml: string) => xml.replace(/<lastmod>[^<]*<\/lastmod>/g, '')

describe('sitemap-words.xml', () => {
  const committed = readFileSync(OUT_FILE, 'utf8')

  it('mọi URL trỏ trang từ điển chuẩn trên www', () => {
    const locs = [...committed.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]!)
    expect(locs.length).toBeGreaterThan(1000)
    const prefix = 'https://www.donghanhcungban.org/goc-hoc-tap/english/tu-dien/'
    expect(locs.filter((l) => !l.startsWith(prefix))).toEqual([])
  })

  it('khớp từ điển hiện tại (chạy `npm run gen:sitemap-words` nếu đỏ)', () => {
    expect(stripDates(committed) === stripDates(buildWordSitemap('x'))).toBe(true)
  })
})
