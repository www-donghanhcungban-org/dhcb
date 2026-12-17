// e2e/helpers/mistakes.ts — Gieo MỘT lỗi Tiếng Anh vào Sổ lỗi để các cổng a11y quét được
// trạng thái "có dữ liệu" (tab "Cần ôn"/"Tất cả" chỉ hiện khi có ít nhất một lỗi).
import type { Page } from '@playwright/test'
import { USER_ID } from './auth'

const LOI_ANH_MAU = {
  id: '9f1d3a2e-1111-4111-8111-111111111111',
  wrong: 'I go to school yesterday',
  corrected: 'I went to school yesterday',
  explanation: 'Quá khứ đơn dùng "went"',
  source: 'speaking',
  dir: 'A',
  createdAt: Date.now() - 86_400_000,
  count: 1,
  lastReviewedAt: null,
  reviewCount: 0,
}

/** Lỗi nằm cả ở localStorage lẫn phản hồi `/api/mistakes` (app đồng bộ khi mở trang). */
export async function seedEnglishMistake(page: Page): Promise<void> {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: `et_mistakes_${USER_ID}`,
    value: [LOI_ANH_MAU],
  })
  await page.route('**/api/mistakes**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ mistakes: [LOI_ANH_MAU] }),
    }),
  )
}
