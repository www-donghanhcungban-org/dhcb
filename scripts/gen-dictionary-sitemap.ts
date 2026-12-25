// scripts/gen-dictionary-sitemap.ts
// Sinh apps/dhcb/public/sitemap-words.xml — 1 URL trang từ điển cho MỖI từ GỐC (bỏ qua biến thể,
// vd "went" có base="go" — chỉ "go" có trang riêng, tránh hàng nghìn URL gần trùng nội dung).
// Sửa từ điển xong thì chạy lại: npm run gen:sitemap-words (test cùng tên canh lệch).

import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDictionaryWords, wordPagePath } from '../apps/server/src/seoPages.js'
import { siteUrl } from '../apps/server/src/siteOrigin.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DICT_DIR = path.join(ROOT, 'apps/dhcb/public/data/dictionary')
export const OUT_FILE = path.join(ROOT, 'apps/dhcb/public/sitemap-words.xml')

export function buildWordSitemap(today: string): string {
  const urls = [...loadDictionaryWords(DICT_DIR).values()]
    .filter((e) => !e.base)
    .map(
      (e) => `  <url>
    <loc>${siteUrl(wordPagePath(e.word))}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>`,
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const xml = buildWordSitemap(new Date().toISOString().slice(0, 10))
  fs.writeFileSync(OUT_FILE, xml)
  console.log(`✅ Đã sinh ${OUT_FILE} — ${xml.split('<loc>').length - 1} URL từ vựng.`)
}
