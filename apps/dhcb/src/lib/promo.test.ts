import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getAppSettings } from './appSettings'
import { isFullAccessPromoActive, effectivePlan } from './promo'

vi.mock('./appSettings.js', () => ({ getAppSettings: vi.fn() }))
const mockedGetAppSettings = vi.mocked(getAppSettings)

// Cấu hình tối thiểu cho test — chỉ promoUntil ảnh hưởng tới các hàm ở đây.
function settingsWith(promoUntil: string | null) {
  return {
    limits: {} as ReturnType<typeof getAppSettings>['limits'],
    promoUntil,
    leaderboardEnabled: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const NOW = new Date('2026-06-01T00:00:00Z')

beforeEach(() => {
  mockedGetAppSettings.mockReset()
})

describe('isFullAccessPromoActive', () => {
  it('promoUntil = null → tắt khuyến mãi', () => {
    mockedGetAppSettings.mockReturnValue(settingsWith(null))
    expect(isFullAccessPromoActive(NOW)).toBe(false)
  })

  it('now TRƯỚC promoUntil → đang khuyến mãi', () => {
    mockedGetAppSettings.mockReturnValue(settingsWith('2026-12-31T23:59:59+07:00'))
    expect(isFullAccessPromoActive(NOW)).toBe(true)
  })

  it('now SAU promoUntil → hết khuyến mãi', () => {
    mockedGetAppSettings.mockReturnValue(settingsWith('2026-01-01T00:00:00Z'))
    expect(isFullAccessPromoActive(NOW)).toBe(false)
  })
})

// Các ca dưới đây PHẢI khớp từng dòng với api/_lib/promo.test.ts — client lệch server thì UI
// mở khoá giọng/hạn mức mà server âm thầm chặn (lỗi đã gặp 2026-07-28).
describe('effectivePlan (phải khớp api/_lib/promo.ts)', () => {
  // GĐ1 2026-09-12: chỉ còn 2 gói nên "nâng đúng 1 bậc" = free → vip (về HẠN MỨC).
  it('khuyến mãi đang bật → free được nâng lên vip', () => {
    mockedGetAppSettings.mockReturnValue(settingsWith('2099-01-01T00:00:00Z'))
    expect(effectivePlan('free', NOW)).toBe('vip')
  })

  it('khuyến mãi đang bật → vip giữ nguyên vip', () => {
    mockedGetAppSettings.mockReturnValue(settingsWith('2099-01-01T00:00:00Z'))
    expect(effectivePlan('vip', NOW)).toBe('vip')
  })

  it('khuyến mãi tắt → giữ nguyên gói thật', () => {
    mockedGetAppSettings.mockReturnValue(settingsWith(null))
    expect(effectivePlan('free', NOW)).toBe('free')
    expect(effectivePlan('vip', NOW)).toBe('vip')
  })
})
