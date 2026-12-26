// Trần số tài khoản tạo bằng email/mật khẩu từ một IP mỗi ngày: chặn lập tài khoản hàng loạt để lấy
// thêm lượt AI. Đủ rộng cho một lớp học sau cùng một mạng. Đăng nhập Google/Apple không tính.
import { consumeDailyCounterStatus, rateLimitSubject, releaseDailyCounter } from './security.js'

export const SIGNUP_IP_DAILY_LIMIT = 30

export const SIGNUP_LIMIT_MESSAGE =
  'Mạng này đã tạo quá nhiều tài khoản hôm nay. Bạn thử lại vào ngày mai hoặc đăng nhập bằng Google.'

const keyOf = (ip: string) => `signup:ip:${rateLimitSubject(ip)}`

/** `false` = đã hết trần. Không đếm được (Redis) thì không chặn: giới hạn theo phút vẫn còn. */
export async function reserveSignup(ip: string): Promise<boolean> {
  if (!ip) return true
  return (await consumeDailyCounterStatus(keyOf(ip), SIGNUP_IP_DAILY_LIMIT)) !== 'exhausted'
}

/** Trả lại lượt khi không tạo được tài khoản. */
export async function releaseSignup(ip: string): Promise<void> {
  if (ip) await releaseDailyCounter(keyOf(ip))
}
