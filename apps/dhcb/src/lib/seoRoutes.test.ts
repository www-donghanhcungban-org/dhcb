// Máy chủ tự dựng đường dẫn trong apps/server/src/seoContent.ts (server không import được mã app);
// lệch với programmingRoutes.ts là canonical/sitemap trỏ URL mà app lại chuyển hướng đi chỗ khác.
import { describe, expect, it } from 'vitest'
import { PROGRAMMING_LEVELS } from '@dhcb/subject-programming/curriculum'
import { PROGRAMMING_LESSONS } from '@dhcb/subject-programming/lessons'
import { PROGRAMMING_SPECIALIZATIONS } from '@dhcb/subject-programming/specializations/registry'
import { buildSeoPages, pageKey } from '../../../server/src/seoContent'
import { duongDanBac, duongDanBaiHoc, duongDanChangHuong } from './programmingRoutes'

describe('đường dẫn trong sổ SEO', () => {
  it('khớp đúng hàm dựng URL của app', () => {
    const pages = buildSeoPages([])
    const spec = PROGRAMMING_SPECIALIZATIONS[0]!
    for (const url of [
      duongDanBaiHoc(PROGRAMMING_LESSONS[0]!),
      duongDanBac(PROGRAMMING_LEVELS[0]!),
      duongDanChangHuong(spec, spec.stages[0]!),
    ]) {
      expect(pages.get(pageKey(url))?.path).toBe(url)
    }
  })
})
