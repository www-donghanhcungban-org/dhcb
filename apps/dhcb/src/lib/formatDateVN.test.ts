import { describe, expect, it } from 'vitest'
import { formatDateVN } from './date'

describe('formatDateVN', () => {
  it('định dạng dd/mm/yyyy theo giờ Việt Nam', () => {
    // 2026-01-01T12:00:00Z = 19:00 giờ VN cùng ngày 2026-01-01
    expect(formatDateVN('2026-01-01T12:00:00Z')).toBe('01/01/2026')
  })

  it('lệch ngày UTC vs VN vẫn ra đúng ngày VN (gần nửa đêm)', () => {
    // 2026-01-01T20:00:00Z = 2026-01-02T03:00:00+07:00 → ngày VN đã sang 02/01
    expect(formatDateVN('2026-01-01T20:00:00Z')).toBe('02/01/2026')
  })

  // AUD-CODE-003: `Intl` ném RangeError("Invalid time value") với ngày hỏng → trước đây làm sập cả
  // trang Ghi chú/Kanban/banner (code cũ chỉ in "Invalid Date"). Dữ liệu ngoài không đáng làm sập UI.
  it.each([['bad'], [''], ['2026-13-45T00:00:00Z']])('ngày hỏng %j → "—", không ném lỗi', (iso) => {
    expect(() => formatDateVN(iso)).not.toThrow()
    expect(formatDateVN(iso)).toBe('—')
  })
})
