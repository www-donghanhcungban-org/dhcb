// E2E: sổ lỗi có BẰNG CHỨNG `/so-tay-loi-sai` (S12-2, AC-11).
//
// Ba thứ chỉ trình duyệt thật mới chốt được: nhãn "ghi tay" không biến thành "có bằng chứng",
// nút "Ôn lại lỗi này" thật sự ĐI TỚI đúng màn/đúng câu, và bộ lọc môn đổi được nội dung mà
// không làm trắng trang.
import { test, expect } from '@playwright/test'
import { mockLogin, USER_ID } from './helpers/auth'

const LOI_ANH = {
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

test.beforeEach(async ({ page }) => {
  // Sổ lỗi môn Anh: gieo cục bộ + để server trả đúng bản đó (đồng bộ khi mở trang).
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: `et_mistakes_${USER_ID}`,
    value: [LOI_ANH],
  })
  await page.route('**/api/mistakes**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ mistakes: [LOI_ANH] }),
    }),
  )
})

test('lỗi không có bằng chứng hiện "ghi tay" và "Ôn lại" đi tới đúng màn nguồn', async ({
  page,
}) => {
  await mockLogin(page, 'vi')
  await page.goto('/so-tay-loi-sai', { waitUntil: 'domcontentloaded' })

  await expect(page.getByRole('group', { name: 'Lọc sổ lỗi theo môn' })).toBeVisible()
  await expect(page.getByText('ghi tay').first()).toBeVisible()
  await expect(page.getByText('có bằng chứng')).toHaveCount(0)

  // Danh sách "Tất cả" hiện nút ôn lại ngay, không phải lật thẻ.
  await page.getByRole('button', { name: /Tất cả/ }).click()
  await page
    .getByRole('link', { name: /Ôn lại ở Luyện nói/ })
    .first()
    .click()
  await expect(page).toHaveURL(/\/luyen-noi/)
})

test('bộ lọc chỉ giữ hai môn và không tải bằng chứng các môn đã gỡ', async ({ page }) => {
  let requests = 0
  await page.route('**/api/learning/evidence*', (route) => {
    requests += 1
    return route.fulfill({ status: 500 })
  })
  await mockLogin(page, 'vi')
  await page.goto('/so-tay-loi-sai', { waitUntil: 'domcontentloaded' })
  const filter = page.getByRole('group', { name: 'Lọc sổ lỗi theo môn' })
  await expect(filter.getByRole('button')).toHaveCount(2)
  await expect(filter.getByRole('button', { name: 'Tiếng Anh' })).toBeVisible()
  await expect(filter.getByRole('button', { name: 'Lập trình' })).toBeVisible()
  expect(requests).toBe(0)
})

test('môn Lập trình nói thẳng "chưa có bằng chứng câu sai" (không sổ ghi tay giả)', async ({
  page,
}) => {
  await mockLogin(page, 'vi')
  await page.goto('/so-tay-loi-sai', { waitUntil: 'domcontentloaded' })

  await page.getByRole('button', { name: 'Lập trình', exact: true }).click()
  await expect(page.getByText('Chưa có bằng chứng câu sai')).toBeVisible()
})
