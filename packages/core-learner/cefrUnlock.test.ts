// Đặc tả docs/specs/2026-12-26-mien-phi-va-dong-gop.md AC-1.
import { describe, it, expect } from 'vitest'
import { computeUnlockedLevels } from './cefrUnlock.js'

describe('computeUnlockedLevels — mọi cấp mở cho mọi tài khoản', () => {
  it('tài khoản free chưa học, chưa thi: mở đủ sáu cấp, đúng thứ tự', () => {
    expect(computeUnlockedLevels()).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
  })

  it('mỗi lần gọi trả mảng riêng — nơi gọi sửa mảng không làm hỏng lần sau', () => {
    computeUnlockedLevels().pop()
    expect(computeUnlockedLevels()).toHaveLength(6)
  })
})
