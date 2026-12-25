import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Bọc dải thông báo nằm trên trang và ghi chiều cao thật của nó vào `--<name>-h`. Trang có khung cao
 * cố định (Chat, Luyện nói…) trừ tổng `--top-h` (index.css), nếu không ô nhập bị đẩy xuống dưới
 * thanh điều hướng.
 */
export default function TopStrip({
  name,
  children,
}: {
  name: 'sign-out' | 'banner'
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const strip = ref.current
    if (!strip) return
    const root = document.documentElement
    const property = `--${name}-h`
    const update = () => root.style.setProperty(property, `${strip.offsetHeight}px`)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(strip)
    return () => {
      observer.disconnect()
      root.style.removeProperty(property)
    }
  }, [name])
  return <div ref={ref}>{children}</div>
}
