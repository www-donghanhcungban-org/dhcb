// Hai liên kết pháp lý dùng chung (đăng ký, trang tài khoản). Mở tab mới để không mất biểu mẫu đang gõ.
const linkClass = 'underline underline-offset-2'

export default function LegalLinks({ isA }: { isA: boolean }) {
  return (
    <>
      <a href="/dieu-khoan" target="_blank" rel="noopener" className={linkClass}>
        {isA ? 'Điều khoản sử dụng' : 'Terms of Use'}
      </a>
      {isA ? ' và ' : ' and '}
      <a href="/quyen-rieng-tu" target="_blank" rel="noopener" className={linkClass}>
        {isA ? 'Chính sách quyền riêng tư' : 'Privacy Policy'}
      </a>
    </>
  )
}
