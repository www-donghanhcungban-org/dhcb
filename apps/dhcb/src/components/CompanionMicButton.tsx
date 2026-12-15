import { PhoneOff, Mic, Square, VolumeX, X } from 'lucide-react'
import type { MicAction } from './companionMic'

export default function CompanionMicButton({
  action,
  placement,
}: {
  action: MicAction
  placement: 'bottom' | 'header' | 'sidebar' | 'collapsed'
}) {
  const { state, disabled, run } = action
  const recording = state === 'recording'
  const [Icon, label, short] =
    state === 'call'
      ? [PhoneOff, 'Kết thúc cuộc gọi', 'Gác máy']
      : state === 'idle'
        ? [Mic, 'Nói với Bạn Đồng Hành', 'Nói']
        : recording
          ? [Square, 'Dừng ghi âm và gửi', 'Gửi']
          : state === 'speaking'
            ? [VolumeX, 'Dừng đọc câu trả lời', 'Dừng đọc']
            : state === 'thinking'
              ? [VolumeX, 'Tắt đọc, vẫn nhận văn bản', 'Tắt đọc']
              : [X, 'Huỷ lượt nói', 'Huỷ']
  const bottom = placement === 'bottom'
  return (
    <button
      type="button"
      lang="vi"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={run}
      className={`tap-44 flex shrink-0 items-center justify-center text-xs font-semibold disabled:opacity-60 ${
        bottom
          ? 'bottom-nav-orb-link text-content relative -mt-3.5 flex-col gap-0.5'
          : 'gap-2 rounded-xl border border-line-subtle bg-surface-card px-2.5 py-1.5 text-content hover:bg-surface-raised'
      } ${placement === 'sidebar' ? 'w-full !justify-start' : ''}`}
    >
      <span
        className={`flex shrink-0 items-center justify-center rounded-2xl ${bottom ? 'bottom-nav-orb h-12 w-12 shadow-lg' : 'h-8 w-8'} ${recording || state === 'call' ? 'bg-rose-600 text-white' : 'bg-accent-400 text-black'}`}
      >
        <Icon aria-hidden="true" className={bottom ? 'h-6 w-6' : 'h-4 w-4'} />
      </span>
      <span className={placement === 'collapsed' ? 'sr-only' : bottom ? 'text-[0.6875rem]' : ''}>
        {short}
      </span>
    </button>
  )
}
