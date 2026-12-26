// Đường tới trang xác minh, chỉ hiện dưới lời báo hết lượt của tài khoản chưa xác minh email
// (packages/core-billing/usage.ts#LIMIT_MESSAGE). Lời báo của khách không nhắc xác minh nên không khớp.
import { Link } from 'react-router-dom'

export default function VerifyEmailLink({ message }: { message: string }) {
  if (!/xác minh email/i.test(message)) return null
  return (
    <Link
      to="/trang-ca-nhan"
      className="mx-auto flex min-h-11 w-fit items-center px-3 text-sm font-semibold text-accent-300 underline underline-offset-2 theme-light:text-accent-900"
    >
      Xác minh email · Verify email
    </Link>
  )
}
