import { expect, test } from '@playwright/test'

test('tiêu đề tab theo tài liệu khi chuyển trang và quay lại', async ({ page }) => {
  const privacy = 'Chính sách quyền riêng tư | Đồng Hành Cùng Bạn'
  await page.goto('/quyen-rieng-tu')
  await expect(page).toHaveTitle(privacy)
  // Liên kết đăng ký mở tab mới. Mô phỏng đổi tuyến trong cùng tab để kiểm tra React Router.
  await page.evaluate(() => {
    history.pushState({}, '', '/dieu-khoan')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page).toHaveTitle('Điều khoản sử dụng | Đồng Hành Cùng Bạn')
  await page.goBack()
  await expect(page).toHaveTitle(privacy)
})
