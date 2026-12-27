import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import VerifyEmailLink from './VerifyEmailLink'

const view = (message: string) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <VerifyEmailLink message={message} />
    </MemoryRouter>,
  )

describe('VerifyEmailLink', () => {
  it('lời báo hết lượt của tài khoản chưa xác minh → có đường tới trang xác minh', () => {
    expect(
      view(
        'Bạn đã dùng hết lượt hôm nay (30 lượt). Xác minh email ở trang cá nhân để nâng hạn mức lên 365 lượt/ngày.',
      ),
    ).toContain('href="/trang-ca-nhan"')
  })

  it.each([
    '',
    'Mất kết nối',
    'Bạn đã dùng hết lượt hôm nay (365 lượt). Mai quay lại nhé.',
    'Bạn đã dùng hết lượt thử. Đăng ký để học tiếp.',
  ])('lỗi khác "%s" → không hiện gì', (message) => {
    expect(view(message)).toBe('')
  })
})
