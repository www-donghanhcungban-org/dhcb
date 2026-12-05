// WebMcpTools.tsx — gắn công cụ WebMCP của site (lib/webMcp.ts) vào trình duyệt có hỗ trợ.
// Không vẽ gì. Phải nằm TRONG <BrowserRouter> vì dùng `useNavigate`.
//
// Trình duyệt thường không có `document.modelContext` → effect thoát ngay, KHÔNG tải thêm chunk
// nào. Có thì nạp động `lib/webMcp` rồi đăng ký; rời cây (hoặc StrictMode chạy effect hai lần) thì
// `AbortController.abort()` gỡ đăng ký, nên không bao giờ bị đăng ký đúp.

import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

// Chỉ để kiểm có/không — đủ rẻ để nằm trong bundle chính; phần nặng nằm ở chunk nạp động.
function hasWebMcp(): boolean {
  const withContext = (host: unknown) =>
    typeof (host as { modelContext?: { registerTool?: unknown } } | undefined)?.modelContext
      ?.registerTool === 'function'
  return (
    (typeof document !== 'undefined' && withContext(document)) ||
    (typeof navigator !== 'undefined' && withContext(navigator))
  )
}

export default function WebMcpTools() {
  const navigate = useNavigate()
  // Giữ `navigate` mới nhất trong ref: công cụ được đăng ký MỘT lần nhưng phải gọi đúng navigate hiện tại.
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  }, [navigate])

  useEffect(() => {
    if (!hasWebMcp()) return
    const controller = new AbortController()
    import('../lib/webMcp')
      .then(({ getModelContext, registerWebMcpTools }) => {
        if (controller.signal.aborted) return
        const context = getModelContext()
        if (context)
          registerWebMcpTools(context, (to) => navigateRef.current(to), controller.signal)
      })
      .catch((err: unknown) => {
        console.warn('[webmcp] Không nạp được công cụ WebMCP:', err)
      })
    return () => controller.abort()
  }, [])

  return null
}
