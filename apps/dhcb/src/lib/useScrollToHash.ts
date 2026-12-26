import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Cuộn tới phần tử có id trong `#…` của URL. Trình duyệt chỉ tự làm khi tải trang; ở app một trang,
 * phần tử đích thường chưa có lúc URL đổi. Đích nằm trong khối gập thì mở khối ra trước.
 */
export function useScrollToHash(ready = true): void {
  const { hash } = useLocation()
  useEffect(() => {
    const target = ready && hash ? document.getElementById(hash.slice(1)) : null
    if (!target) return
    let block = target.closest('details')
    while (block) {
      block.open = true
      block = block.parentElement?.closest('details') ?? null
    }
    const frame = requestAnimationFrame(() =>
      target.scrollIntoView({ block: 'start', behavior: 'instant' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [hash, ready])
}
