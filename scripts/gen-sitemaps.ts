// scripts/gen-sitemaps.ts — Sinh sitemap.xml (trang công khai, từ sổ apps/server/src/seoContent.ts)
// và sitemap-words.xml (MỘT URL cho mỗi từ GỐC; bỏ biến thể để tránh trang gần trùng nội dung).
// Đổi nội dung xong thì chạy: npm run gen:sitemaps (test cùng tên canh lệch).
//
// Không ghi <lastmod>: ta không theo dõi ngày sửa từng trang, ghi ngày chạy script là ngày giả.

import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadSiteData, wordPagePath, type SiteData } from '../apps/server/src/seoPages.js'
import { siteUrl } from '../apps/server/src/siteOrigin.js'

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/dhcb/public')
export const PAGES_FILE = path.join(PUBLIC, 'sitemap.xml')
export const WORDS_FILE = path.join(PUBLIC, 'sitemap-words.xml')

function urlset(paths: string[]): string {
  const urls = paths.map((p) => `  <url><loc>${siteUrl(p)}</loc></url>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
}

export function buildSitemaps(data: SiteData = loadSiteData(path.join(PUBLIC, 'data'))) {
  return {
    pages: urlset(['/', ...[...data.pages.values()].map((p) => p.path)]),
    words: urlset([...data.words.values()].filter((e) => !e.base).map((e) => wordPagePath(e.word))),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { pages, words } = buildSitemaps()
  fs.writeFileSync(PAGES_FILE, pages)
  fs.writeFileSync(WORDS_FILE, words)
  const count = (xml: string) => xml.split('<loc>').length - 1
  console.log(`✅ sitemap.xml ${count(pages)} URL · sitemap-words.xml ${count(words)} URL`)
}
