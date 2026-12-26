import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { MOCK_APP_SETTINGS, mockLogin } from './helpers/auth'
import { freezeAnimations } from './helpers/axe'
import { mockSupportInfo } from './helpers/realDataMocks'

async function mockPolicy(page: Page) {
  await page.route('**/api/app-settings**', (route) => route.fulfill({ json: MOCK_APP_SETTINGS }))
}

for (const width of [390, 1440]) {
  test(`Giới thiệu học hỏi công khai, không ép đăng nhập (${width}px)`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await mockPolicy(page)
    await page.goto('/gioi-thieu')
    await expect(
      page.getByRole('heading', { name: 'Học điều bạn muốn. Hiểu điều bạn học.' }),
    ).toBeVisible()
    await expect(
      page.getByText('Thử ngay, không cần đăng nhập. Các tính năng AI dùng thử có hạn mức.', {
        exact: true,
      }),
    ).toBeVisible()
    await expect(
      page.getByText('Mọi bài học, cấp tiếng Anh và bậc lập trình đều mở.'),
    ).toBeVisible()
    await freezeAnimations(page)
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await testInfo.attach(`about-${width}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    })
    await page.getByRole('link', { name: 'Bắt đầu học miễn phí', exact: true }).click()
    await expect(page).toHaveURL(/\/bat-dau$/)
  })
}

test('Landing tiếng Anh giữ ý định khi chuyển vào luồng khách', async ({ page }) => {
  await page.goto('/welcome')
  await page.getByRole('button', { name: 'Bắt đầu học miễn phí', exact: true }).click()
  await expect(page).toHaveURL(/\/bat-dau\?mon=english$/)
})

test('không còn bán gói: link nâng cấp cũ về trang Đóng góp, chọn được số tiền', async ({
  page,
}) => {
  await mockLogin(page)
  await mockSupportInfo(page)
  await page.goto('/nang-cap')
  await expect(page).toHaveURL(/\/dong-gop$/)
  await expect(page.getByText('không đổi lấy quyền lợi riêng')).toBeVisible()
  await expect(page.getByText(/VIP|Nâng cấp/)).toHaveCount(0)

  const qr = page.getByRole('img', { name: 'Mã QR chuyển khoản đóng góp' })
  await expect(qr).not.toHaveAttribute('src', /amount=/)
  await page.getByRole('button', { name: '50.000đ' }).click()
  await expect(qr).toHaveAttribute('src', /amount=50000/)
  await freezeAnimations(page)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
})

test('trang Đóng góp: lỗi tải có nút thử lại', async ({ page }) => {
  await mockLogin(page)
  let fail = true
  await page.route('**/api/support-info', (route) =>
    fail
      ? route.fulfill({ status: 503, json: { error: 'x' } })
      : route.fulfill({
          json: { bankAccount: '0000000000', bankName: 'MBBank', transferNote: 'UNG HO CONG DONG' },
        }),
  )
  await page.route('**/api/contributors', (route) => route.fulfill({ json: { contributors: [] } }))
  await page.goto('/dong-gop')
  await expect(page.getByText('Chưa có khoản đóng góp nào được ghi nhận.')).toBeVisible()
  await expect(page.getByText('Bạn vẫn học bình thường.')).toBeVisible()
  fail = false
  await page.getByRole('button', { name: /Thử lại/ }).click()
  await expect(page.getByText('0000000000')).toBeVisible()
})
