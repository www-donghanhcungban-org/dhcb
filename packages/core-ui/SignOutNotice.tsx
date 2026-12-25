import { useSyncExternalStore } from 'react'
import { buttonClass } from './buttonStyles'
import { confirmSignOut, onSignOutChange, signOutState } from './signOut'

const TEXT = {
  vi: {
    title: 'Máy chủ chưa xác nhận việc đăng xuất.',
    body: 'Trình duyệt này đã đăng xuất và sẽ tự gửi lại khi có mạng. Nếu dùng chung máy, hãy để trang này mở tới khi dòng này biến mất.',
    retry: 'Gửi lại ngay',
    sending: 'Đang gửi…',
  },
  en: {
    title: 'The server has not confirmed your sign-out yet.',
    body: 'This browser is signed out and will retry when it is back online. On a shared computer, keep this page open until this message disappears.',
    retry: 'Retry now',
    sending: 'Sending…',
  },
}

/** Báo rằng lần đăng xuất vừa rồi chưa tới được máy chủ. Không đóng được: tự mất khi đã xong. */
export function SignOutNotice({ lang }: { lang: 'vi' | 'en' }) {
  const state = useSyncExternalStore(onSignOutChange, signOutState, signOutState)
  if (state === 'none') return null
  const text = TEXT[lang]
  const sending = state === 'sending'
  return (
    <div
      role="status"
      data-sign-out-notice
      className="border-b border-amber-500/40 bg-amber-500/10 text-sm text-zinc-100"
    >
      <div className="max-w-3xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex-1 basis-64 leading-relaxed">
          <strong className="font-semibold">{text.title}</strong> {text.body}
        </p>
        <button
          type="button"
          // Không dùng `disabled`: nút đang giữ tiêu điểm mà bị khoá thì người dùng bàn phím mất chỗ.
          aria-disabled={sending}
          onClick={() => void confirmSignOut()}
          className={buttonClass({ variant: 'outline' })}
        >
          {sending ? text.sending : text.retry}
        </button>
      </div>
    </div>
  )
}
