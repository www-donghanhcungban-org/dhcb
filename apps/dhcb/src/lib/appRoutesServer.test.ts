// Máy chủ trả 404 cho đường dẫn không có trong apps/server/src/appRoutes.ts. Thêm route vào App.tsx
// mà quên khai ở đó là trang THẬT bị 404 và rớt khỏi công cụ tìm kiếm — test này canh chỗ đó.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isKnownAppPath } from '../../../server/src/appRoutes'
import { LEGACY_NOTES_PATHS, REMOVED_DOMAIN_PATHS } from './navPaths'
import { PROGRAMMING_PREFIX } from './programmingRoutes'
import {
  duongDanMonTiengAnh,
  LEGACY_ENGLISH_PREFIXES,
  LEGACY_SUBJECTS_PREFIXES,
} from './subjectsHost'

const APP = readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8')
const ENGLISH = duongDanMonTiengAnh()

// Biểu thức trong `path={…}` sinh từ danh sách → lấy thẳng danh sách đó.
const FROM_LISTS: Record<string, readonly string[]> = {
  path: [...LEGACY_NOTES_PATHS, ...REMOVED_DOMAIN_PATHS],
  prefix: [...LEGACY_ENGLISH_PREFIXES, ...LEGACY_SUBJECTS_PREFIXES],
  '`${prefix}/*`': [...LEGACY_ENGLISH_PREFIXES, ...LEGACY_SUBJECTS_PREFIXES].map((p) => `${p}/a/b`),
}

function expand(literal: string | undefined, expression: string | undefined): readonly string[] {
  if (literal !== undefined) return [literal]
  const known = FROM_LISTS[expression!]
  if (known) return known
  if (expression === 'PROGRAMMING_PREFIX') return [PROGRAMMING_PREFIX]
  if (expression === 'duongDanMonTiengAnh()') return [ENGLISH]
  return [
    expression!
      .slice(1, -1)
      .replace('${ENGLISH_PREFIX}', ENGLISH)
      .replace('${PROGRAMMING_PREFIX}', PROGRAMMING_PREFIX),
  ]
}

const ROUTES = [...APP.matchAll(/\bpath=(?:"([^"]+)"|\{(`[^`]*`|[\w()]+)\})/g)].flatMap((m) =>
  expand(m[1], m[2]),
)

const sample = (route: string) =>
  route.replace(':subjectId', 'english').replace(/:\w+/g, 'abc').replace(/\*$/, 'a/b')

describe('danh sách đường dẫn của máy chủ', () => {
  it('đọc được MỌI thuộc tính path trong App.tsx', () => {
    const attributes = APP.match(/\bpath=/g)!.length
    expect([...APP.matchAll(/\bpath=(?:"[^"]+"|\{(?:`[^`]*`|[\w()]+)\})/g)]).toHaveLength(
      attributes,
    )
  })

  it('nhận mọi route của app (trừ route bắt tất cả)', () => {
    const missing = ROUTES.filter((r) => r !== '*' && !isKnownAppPath(sample(r)))
    expect(missing).toEqual([])
  })

  it('không nhận đường dẫn bịa', () => {
    for (const url of [
      '/khong-co-trang-nay',
      '/admin',
      '/wp-login.php',
      '/assets/cu.js',
      '/ghi-chu/xyz',
      '/goc-hoc-tap/khong-co-mon',
      '/goc-hoc-tap/english/xyz',
    ]) {
      expect(isKnownAppPath(url), url).toBe(false)
    }
  })

  it('không phân biệt hoa thường và dấu gạch cuối, giống React Router', () => {
    expect(isKnownAppPath('/Login/')).toBe(true)
    expect(isKnownAppPath('/')).toBe(true)
  })
})
