// packages/core-billing/prices.ts — Chu kỳ của các đơn VIP đã tạo trước khi ngừng bán
// (docs/specs/2026-12-26-mien-phi-va-dong-gop.md). Webhook vẫn cần để cấp đúng số ngày cho tiền đã
// chuyển. Bảng `plan_prices` và `price_promo` giữ nguyên trong CSDL, mã không còn đọc.

export type PayableCycle = '10day' | 'month' | 'year'
export type PayablePlan = 'vip'

export const CYCLE_DAYS: Record<PayableCycle, number> = { '10day': 10, month: 30, year: 365 }
