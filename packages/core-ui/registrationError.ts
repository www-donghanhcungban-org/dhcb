const messages = {
  minute: {
    vi: 'Quá nhiều yêu cầu. Vui lòng thử lại sau 1 phút.',
    en: 'Too many requests. Try again in 1 minute.',
  },
  daily: {
    vi: 'Mạng này đã đạt giới hạn đăng ký hôm nay. Vui lòng thử lại vào ngày mai.',
    en: 'This network has reached its daily sign-up limit. Try again tomorrow.',
  },
  unavailable: {
    vi: 'Dịch vụ đăng ký tạm thời gián đoạn. Vui lòng thử lại sau.',
    en: 'Sign-up is temporarily unavailable. Please try again later.',
  },
  rejected: {
    vi: 'Không thể tạo tài khoản. Vui lòng kiểm tra thông tin hoặc thử đăng nhập.',
    en: 'Unable to create an account. Check your details or try signing in.',
  },
}

export class RegistrationError extends Error {
  constructor(readonly reason: keyof typeof messages) {
    super(reason)
  }
  localized(lang: 'vi' | 'en') {
    return messages[this.reason][lang]
  }
}
