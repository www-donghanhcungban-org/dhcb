// apps/dhcb/src/components/useDialogBehavior.ts — 6 hành vi bắt buộc của một hộp thoại,
// tách từ `Modal.tsx` để các hộp thoại có bố cục đặc thù (header gradient, khung 3 cột,
// canvas vẽ…) dùng lại được mà KHÔNG phải đổi giao diện.
//
// Vì sao tách hook thay vì ép mọi chỗ dùng <Modal>: <Modal> áp một khung cố định
// (nền zinc-900, tiêu đề chữ đậm + nút X ở góc). Nhiều hộp thoại trong dự án có
// header riêng (thanh gradient, đồng hồ đếm ngược, tab…) nên lắp vào <Modal> sẽ
// PHÁ bố cục thị giác — điều bị cấm ở đợt sửa này. Hook giữ nguyên giao diện,
// chỉ bổ sung hành vi.
//
// Sáu hành vi (WAI-ARIA APG, giống hệt Modal.tsx):
//   1. role="dialog" + aria-modal="true" + aria-labelledby trỏ tới tiêu đề
//   2. Escape để đóng
//   3. Bẫy tiêu điểm: Tab/Shift+Tab chạy vòng trong hộp thoại
//   4. Tự đưa tiêu điểm vào khi mở, TRẢ tiêu điểm về nút đã mở nó khi đóng
//   5. (bấm ra nền — tuỳ nơi dùng, xem `backdropProps`)
//   6. Khoá cuộn trang nền khi hộp thoại đang mở
import { useCallback, useEffect, useId, useRef } from 'react'

/** Các phần tử có thể nhận tiêu điểm bàn phím bên trong hộp thoại. */
const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Khoá cuộn trang nền theo SỐ hộp đang mở: các hộp chồng nhau có thể đóng không theo thứ tự (đổi trang
// gỡ hộp dưới trước), nên mỗi hộp tự nhớ và trả giá trị cũ thì trang mới kẹt ở `hidden`.
let openDialogs = 0
let pageOverflow = ''
function lockPageScroll(): () => void {
  if (openDialogs++ === 0) {
    pageOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  return () => {
    if (--openDialogs === 0) document.body.style.overflow = pageOverflow
  }
}

export type UseDialogBehaviorResult = {
  /** Gắn vào khung hộp thoại: `<div {...dialogProps}>`. */
  dialogProps: {
    // React 19: useRef(null) trả RefObject<T | null> — xem StudioDialogue.tsx.
    ref: React.RefObject<HTMLDivElement | null>
    role: 'dialog'
    'aria-modal': true
    'aria-labelledby': string
    tabIndex: -1
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void
  }
  /** Gắn `id={titleId}` vào phần tử tiêu đề để aria-labelledby trỏ đúng. */
  titleId: string
  /** Gắn vào LỚP NỀN nếu muốn bấm ra ngoài là đóng. */
  backdropProps: { onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void }
}

/**
 * @param onClose gọi khi người dùng bấm Escape (hoặc bấm nền, nếu dùng `backdropProps`).
 * @param open hộp thoại có đang mở không. Nhiều component gọi hook TRƯỚC câu
 *   `if (!isOpen) return null`, nên cần cờ này để không khoá cuộn nền khi đang đóng.
 */
export function useDialogBehavior(onClose: () => void, open = true): UseDialogBehaviorResult {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  // Nhớ phần tử đang có tiêu điểm TRƯỚC khi mở, để trả lại lúc đóng (yêu cầu 4).
  const openerRef = useRef<HTMLElement | null>(null)
  // Giữ callback mới nhất để effect không phải chạy lại mỗi lần cha render lại.
  // Cập nhật trong effect (không phải lúc render) theo luật react-hooks/refs.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return

    const panel = panelRef.current
    // Tiêu điểm đã ở trong hộp (StrictMode chạy effect hai lần) thì giữ nút mở đã nhớ lần trước.
    if (!panel?.contains(document.activeElement))
      openerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null

    // Đưa tiêu điểm vào phần tử focus được đầu tiên; không có thì focus chính khung
    // hộp thoại (nó có tabIndex={-1}) để trình đọc màn hình đọc tiêu đề.
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE)
    // `preventScroll`: hộp thoại vừa mở đã ở đúng đầu nội dung, nhưng trình duyệt vẫn "cuộn
    // phần tử vừa nhận tiêu điểm vào tầm nhìn" — với hộp thoại có HEADER DÍNH thì cú cuộn đó
    // đẩy chính phần tử đầu tiên xuống dưới header và nó bị che mất một phần. Thấy được ở
    // panel "Mục lục" trên mobile (ảnh chụp Tầng 8b, S07-2). Tiêu điểm VẪN vào đúng chỗ —
    // chỉ bỏ cú cuộn thừa, nên 6 hành vi APG không đổi.
    ;(first ?? panel)?.focus({ preventScroll: true })

    // Khoá cuộn nền: nếu không, cuộn chuột trên hộp thoại sẽ kéo trang phía sau.
    const unlock = lockPageScroll()

    return () => {
      unlock()

      // Trả tiêu điểm về nút đã mở hộp thoại — NHƯNG chỉ khi nút đó còn nằm trong DOM.
      // `focus()` trên phần tử đã bị gỡ là lệnh KHÔNG LÀM GÌ, và khi đó tiêu điểm rơi về
      // <body>: trình đọc màn hình mất ngữ cảnh, người dùng bàn phím phải Tab lại từ đầu trang.
      //
      // Xảy ra thật khi việc đóng hộp thoại ĐỒNG THỜI là điều hướng (chọn một kết quả trong
      // panel "Mục lục" là một <a> — trang cũ unmount kèm luôn cái nút mở panel). Trước React 19
      // cleanup thường chạy kịp trước khi unmount nên hiếm khi lộ; React 19 đổi thời điểm chạy
      // cleanup nên `e2e/outline-english.spec.ts:119` bắt đầu đỏ dưới tải full-suite (xanh khi
      // chạy riêng — đúng dấu hiệu phụ thuộc thời điểm).
      const opener = openerRef.current
      if (opener?.isConnected) {
        opener.focus()
        if (opener !== document.body && document.activeElement === opener) return
      }
      // Hộp này chồng lên hộp khác mà không trả được (nút mở đã bị khoá lúc chờ máy chủ, nên lúc mở
      // tiêu điểm đã ở <body>): về hộp nằm dưới, nếu không thì Tab và Escape của hộp đó mất tác dụng.
      const under = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
      )
        .filter((el) => el !== panel)
        .at(-1)
      if (under) {
        under.focus({ preventScroll: true })
        return
      }
      if (opener?.isConnected) return
      // Dự phòng: đưa tiêu điểm vào landmark chính của trang mới thay vì để rơi về <body>.
      // <main> không focus được sẵn nên phải gắn tabindex=-1 (không vào thứ tự Tab, chỉ cho
      // phép focus bằng mã) — giữ nguyên thuộc tính nếu trang đã tự khai.
      const main = document.querySelector('main')
      if (!main) return
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
      main.focus({ preventScroll: true })
    }
  }, [open])

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      // Hộp này đóng xong thì trình duyệt không được dùng tiếp phím đó để đóng <dialog> nằm dưới.
      e.preventDefault()
      onCloseRef.current()
      return
    }
    if (e.key !== 'Tab') return

    // Bẫy tiêu điểm: tới cuối thì vòng về đầu và ngược lại.
    const panel = panelRef.current
    if (!panel) return
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    )
    if (items.length === 0) return
    const first = items[0]!
    const last = items[items.length - 1]!
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }, [])

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // Chỉ đóng khi bấm ĐÚNG lớp nền, không phải phần tử con.
    if (e.target === e.currentTarget) onCloseRef.current()
  }, [])

  return {
    dialogProps: {
      ref: panelRef,
      role: 'dialog',
      'aria-modal': true,
      'aria-labelledby': titleId,
      tabIndex: -1,
      onKeyDown,
    },
    titleId,
    backdropProps: { onMouseDown },
  }
}
