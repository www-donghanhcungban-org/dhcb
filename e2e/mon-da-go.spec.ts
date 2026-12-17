import { expect, test } from '@playwright/test'
import { mockLogin } from './helpers/auth'

for (const id of ['mathematics', 'physics', 'chemistry', 'biology']) {
  test(`liên kết bài học cũ của ${id} thông báo đã ngừng mở`, async ({ page }) => {
    await mockLogin(page, 'vi', 'dark-blue')
    await page.goto(`/goc-hoc-tap/${id}/bai-hoc/bai-cu`)
    await expect(page.getByRole('heading', { name: 'Môn học này không còn mở' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Xem các môn học' })).toHaveAttribute(
      'href',
      '/goc-hoc-tap',
    )
    const navigation = page.getByRole('complementary', { name: 'Điều hướng chính (desktop)' })
    for (const label of ['Toán học', 'Vật lí', 'Hóa học', 'Sinh học']) {
      await expect(navigation.getByRole('link', { name: label, exact: true })).toHaveCount(0)
    }
  })
}
