// Hai liên kết pháp lý dùng chung (đăng ký, trang tài khoản). Mở tab mới để không mất biểu mẫu đang gõ.
const linkClass = 'underline underline-offset-2'

type LegalProps = { isA: boolean; appUrl?: string }
export default function LegalLinks({ isA, appUrl = '' }: LegalProps) {
  return (
    <>
      <a
        href={appUrl.replace(/\/$/, '') + '/dieu-khoan'}
        target="_blank"
        rel="noopener"
        className={linkClass}
      >
        {isA ? 'Điều khoản sử dụng' : 'Terms of Use'}
      </a>
      {isA ? ' và ' : ' and '}
      <a
        href={appUrl.replace(/\/$/, '') + '/quyen-rieng-tu'}
        target="_blank"
        rel="noopener"
        className={linkClass}
      >
        {isA ? 'Chính sách quyền riêng tư' : 'Privacy Policy'}
      </a>
    </>
  )
}

export function RegistrationConsent({
  isA,
  appUrl,
  accepted,
  setAccepted,
}: LegalProps & { accepted: boolean; setAccepted: (value: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2 text-xs text-zinc-300">
      <input
        type="checkbox"
        required
        checked={accepted}
        onChange={(e) => setAccepted(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0"
      />
      <span>
        {isA ? 'Tôi đủ 16 tuổi trở lên và đồng ý với ' : 'I am 16 or older and agree to the '}
        <LegalLinks appUrl={appUrl} isA={isA} />.
      </span>
    </label>
  )
}

export function GoogleNotice({ isA, appUrl }: LegalProps) {
  return (
    <p className="text-center text-xs text-zinc-400 mt-1">
      {isA
        ? 'Tiếp tục nghĩa là bạn đủ 16 tuổi và đồng ý với '
        : 'By continuing you confirm you are 16 or older and agree to the '}
      <LegalLinks appUrl={appUrl} isA={isA} />.
    </p>
  )
}
