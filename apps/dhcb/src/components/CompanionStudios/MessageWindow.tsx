import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'

// Cuộn riêng danh sách, kể cả khi nội dung đang được trả dần. Không kéo cả trang
// và không cướp vị trí đọc khi người dùng đã cuộn lên xem tin cũ.
export default function MessageWindow({
  children,
  voice = false,
  sentId,
}: {
  children: ReactNode
  voice?: boolean
  sentId?: string
}) {
  const pane = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [away, setAway] = useState<{ id?: string } | null>(null)
  function latest() {
    follow.current = true
    setAway(null)
    if (pane.current) pane.current.scrollTop = pane.current.scrollHeight
  }
  useLayoutEffect(() => {
    follow.current = true
    if (pane.current) pane.current.scrollTop = pane.current.scrollHeight
  }, [sentId])
  useLayoutEffect(() => {
    const element = pane.current
    const inner = content.current
    if (!element || !inner || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (follow.current) element.scrollTop = element.scrollHeight
    })
    observer.observe(element)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (follow.current && pane.current) pane.current.scrollTop = pane.current.scrollHeight
  }, [children])
  return (
    <div className={voice ? 'min-w-0' : 'flex min-h-0 flex-1 flex-col'}>
      <div
        role="log"
        aria-label={voice ? 'Nội dung đàm thoại' : 'Tin nhắn'}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Người dùng bàn phím cần Tab vào khung để cuộn bằng phím mũi tên.
        tabIndex={0}
        ref={pane}
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop <= 32
          if (follow.current) setAway(null)
          else if (!away || away.id !== sentId) setAway({ id: sentId })
        }}
        className={`overflow-y-auto overscroll-y-contain [scrollbar-gutter:stable] [overflow-wrap:anywhere] pr-1 focus-visible:outline-accent-400 ${voice ? 'max-h-[28dvh] min-h-[60px] text-xs' : 'min-h-0 flex-1'}`}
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
