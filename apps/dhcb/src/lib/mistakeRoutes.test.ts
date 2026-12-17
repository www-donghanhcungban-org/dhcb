// mistakeRoutes.test.ts — MỘT bảng ánh xạ nguồn lỗi → URL (S12-2, AC-11).
//
// Bẫy thật file này canh: đặc tả viết route trò chuyện là `/tro-chuyen`, còn `App.tsx` khai
// `/tro-truyen`. Test so với route THẬT để không ai "sửa cho đúng đặc tả" rồi đẻ ra link chết.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DUONG_DAN_NGUON_LOI, duongDanOnLaiLoiAnh, neoCauHoi } from './mistakeRoutes'
import { ENGLISH_PREFIX } from './englishRoutes'

describe('mistakeRoutes', () => {
  it('mọi nguồn lỗi môn Anh đều có đúng một đường dẫn nội bộ', () => {
    const all = Object.values(DUONG_DAN_NGUON_LOI)
    expect(all).toHaveLength(3)
    for (const href of all) expect(href.startsWith('/')).toBe(true)
    expect(new Set(all).size).toBe(3) // không hai nguồn nào trỏ chung một chỗ
  })

  it('đường dẫn đó là route CÓ THẬT trong App.tsx (không phải tên trong đặc tả)', () => {
    const app = readFileSync(join(process.cwd(), 'apps/dhcb/src/App.tsx'), 'utf8')
    for (const href of Object.values(DUONG_DAN_NGUON_LOI)) {
      const suffix = href.slice(ENGLISH_PREFIX.length)
      expect(app, `App.tsx không khai route ${href}`).toContain(
        `path={\`\${ENGLISH_PREFIX}${suffix}\`}`,
      )
    }
  })

  it('duongDanOnLaiLoiAnh trả đúng màn nguồn', () => {
    expect(duongDanOnLaiLoiAnh('chat')).toBe('/goc-hoc-tap/english/tro-truyen')
    expect(duongDanOnLaiLoiAnh('writing')).toBe('/goc-hoc-tap/english/luyen-viet')
    expect(duongDanOnLaiLoiAnh('speaking')).toBe('/goc-hoc-tap/english/luyen-noi')
  })

  it('neo câu đếm từ 1 cho người đọc, dữ liệu đếm từ 0', () => {
    expect(neoCauHoi(0)).toBe('cau-1')
    expect(neoCauHoi(9)).toBe('cau-10')
  })
})
