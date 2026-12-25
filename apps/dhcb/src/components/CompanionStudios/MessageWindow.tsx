import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'

/** Chỗ nghỉ khi bám theo tin mới: cuối danh sách, hoặc ĐẦU thẻ số hỗ trợ (xem `supportLatest`). */
function restingTop(pane: HTMLElement, supportLatest: boolean): number {
  const bottom = pane.scrollHeight - pane.clientHeight
  const card = supportLatest && [...pane.querySelectorAll('[data-support-card]')].at(-1)
  if (!card) return bottom
  // Khung quá thấp (điện thoại nhỏ) để thấy cả lời dẫn lẫn số đầu tiên thì dừng ngay ở số đó.
  const first = card.querySelector('a') ?? card
  const tooShort =
    first.getBoundingClientRect().bottom - card.getBoundingClientRect().top > pane.clientHeight
  // Bù vài px: đo lúc tin còn đang trượt vào thì dòng đầu sẽ lẹm dưới mép khung khi trượt xong.
  const target = tooShort
    ? first.getBoundingClientRect().top - 12
    : card.getBoundingClientRect().top
  return Math.min(bottom, pane.scrollTop + target - pane.getBoundingClientRect().top)
}

// Cuộn riêng danh sách, kể cả khi nội dung đang được trả dần. Không kéo cả trang
// và không cướp vị trí đọc khi người dùng đã cuộn lên xem tin cũ.
export default function MessageWindow({
  children,
  voice = false,
  sentId,
  supportLatest = false,
}: {
  children: ReactNode
  voice?: boolean
  sentId?: string
  /** Tin mới nhất có thẻ số hỗ trợ → dừng ở đầu thẻ, để số đầu tiên không trôi khỏi màn nhỏ. */
  supportLatest?: boolean
}) {
  const pane = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [away, setAway] = useState<{ id?: string } | null>(null)
  const settle = useCallback(() => {
    if (pane.current) pane.current.scrollTop = restingTop(pane.current, supportLatest)
  }, [supportLatest])
  function latest() {
    follow.current = true
    setAway(null)
    settle()
  }
  useLayoutEffect(() => {
    follow.current = true
  }, [sentId])
  useLayoutEffect(() => {
    const element = pane.current
    const inner = content.current
    if (!element || !inner || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (follow.current) settle()
    })
    observer.observe(element)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [settle])
  useLayoutEffect(() => {
    if (follow.current) settle()
  }, [children, settle])
  // Riêng lượt có thẻ hỗ trợ thì kéo cả trang, để khung tin không khuất sau thanh điều hướng đáy.
  useLayoutEffect(() => {
    if (supportLatest) pane.current?.scrollIntoView({ block: 'nearest' })
  }, [supportLatest])
  return (
    <div className={voice ? 'min-w-0' : 'flex min-h-0 flex-1 flex-col'}>
      <div
        role="log"
        aria-label={voice ? 'Nội dung đàm thoại' : 'Tin nhắn'}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Người dùng bàn phím cần Tab vào khung để cuộn bằng phím mũi tên.
        tabIndex={0}
        ref={pane}
        onScroll={({ currentTarget: el }) => {
          const resting = restingTop(el, supportLatest)
          follow.current = Math.abs(resting - el.scrollTop) <= 32
          // Kéo quá thẻ xuống tới cuối cũng là đang xem tin mới nhất.
          if (el.scrollTop >= resting - 32) setAway(null)
          else if (!away || away.id !== sentId) setAway({ id: sentId })
        }}
        className={`overflow-y-auto overscroll-y-contain [scrollbar-gutter:stable] [overflow-wrap:anywhere] scroll-mb-[calc(var(--bnav-h)+0.5rem)] pr-1 focus-visible:outline-accent-400 ${voice ? 'max-h-[28dvh] min-h-[60px] text-xs' : 'min-h-0 flex-1'}`}
      >
        <div ref={content} className={voice ? 'space-y-1.5' : 'space-y-4 pb-4'}>
          {children}
        </div>
      </div>
      {away && away.id === sentId && (
        <button
          type="button"
          onClick={latest}
          className="tap-44-y mx-auto flex shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-content hover:bg-surface-raised"
        >
          <ArrowDown aria-hidden="true" className="h-4 w-4" /> Tin mới nhất
        </button>
      )}
    </div>
  )
}
