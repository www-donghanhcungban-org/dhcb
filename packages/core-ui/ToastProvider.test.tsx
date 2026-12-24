// @vitest-environment happy-dom
// Audit 2026-09-30 C2: toast không có vùng aria-live (trình đọc màn hình không bao giờ đọc) và tự
// tắt sau 4 giây cố định (người đọc chậm không kịp). Canh: hai vùng live luôn có mặt, lỗi đi vùng
// alert, thời gian theo loại + độ dài, dừng hẹn giờ khi rê chuột/focus.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ToastProvider, toastDurationMs, useToast } from './ToastProvider.js'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
let api: ReturnType<typeof useToast>
const setApi = (value: ReturnType<typeof useToast>) => {
  api = value
}

/** Lấy API toast ra ngoài để test gọi trực tiếp (gán trong effect, không gán lúc render). */
function Grab() {
  const toast = useToast()
  useEffect(() => setApi(toast), [toast])
  return null
}

beforeEach(async () => {
  vi.useFakeTimers()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    )
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
})

const alertRegion = () => container.querySelector('[aria-live="assertive"]')
const statusRegion = () => container.querySelector('[aria-live="polite"]')

describe('ToastProvider — vùng thông báo đọc được', () => {
  it('hai vùng live có sẵn trong DOM ngay cả khi chưa có toast nào', () => {
    expect(alertRegion()).not.toBeNull()
    expect(statusRegion()).not.toBeNull()
    expect(alertRegion()?.textContent).toBe('')
  })

  it('vùng live KHÔNG mang role alert/status (tránh "alert" rỗng trên mọi trang)', () => {
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(container.querySelector('[role="status"]')).toBeNull()
  })

  it('lỗi vào vùng assertive; thành công/thông tin vào vùng polite', async () => {
    await act(async () => {
      api.error('Mất mạng')
      api.success('Đã lưu')
      api.info('Mẹo nhỏ')
    })
    expect(alertRegion()?.textContent).toContain('Mất mạng')
    expect(alertRegion()?.textContent).not.toContain('Đã lưu')
    expect(statusRegion()?.textContent).toContain('Đã lưu')
    expect(statusRegion()?.textContent).toContain('Mẹo nhỏ')
    expect(statusRegion()?.textContent).not.toContain('Mất mạng')
  })
})

describe('toastDurationMs — đủ thời gian đọc', () => {
  it('thông tin/thành công tối thiểu 5 giây, lỗi tối thiểu 10 giây', () => {
    expect(toastDurationMs('info', 'Ok')).toBe(5000)
    expect(toastDurationMs('success', 'Ok')).toBe(5000)
    expect(toastDurationMs('error', 'Lỗi')).toBe(10000)
  })

  it('câu dài thì sống lâu hơn (60 ms/ký tự)', () => {
    const long = 'x'.repeat(300)
    expect(toastDurationMs('info', long)).toBe(18000)
    expect(toastDurationMs('error', long)).toBe(18000)
  })
})

describe('ToastProvider — hẹn giờ', () => {
  it('lỗi KHÔNG tắt sau 4 giây như trước, tắt sau 10 giây', async () => {
    await act(async () => api.error('Không lưu được'))
    await act(async () => vi.advanceTimersByTime(4000))
    expect(alertRegion()?.textContent).toContain('Không lưu được')
    await act(async () => vi.advanceTimersByTime(6000))
    expect(alertRegion()?.textContent).toBe('')
  })

  it('rê chuột vào toast thì dừng hẹn giờ; rời ra thì chạy tiếp phần CÒN LẠI', async () => {
    await act(async () => api.info('Đang đồng bộ'))
    await act(async () => vi.advanceTimersByTime(3000))
    const item = statusRegion()?.firstElementChild as HTMLElement
    await act(async () => {
      item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    await act(async () => vi.advanceTimersByTime(20000))
    expect(statusRegion()?.textContent).toContain('Đang đồng bộ')
    await act(async () => {
      item.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))
    })
    // Còn 2 giây (5 − 3): chưa tắt ở 1,9 giây, tắt sau 2 giây.
    await act(async () => vi.advanceTimersByTime(1900))
    expect(statusRegion()?.textContent).toContain('Đang đồng bộ')
    await act(async () => vi.advanceTimersByTime(200))
    expect(statusRegion()?.textContent).toBe('')
  })

  it('focus vào nút đóng cũng dừng hẹn giờ', async () => {
    await act(async () => api.success('Đã gửi'))
    const close = container.querySelector(
      'button[aria-label="Đóng thông báo"]',
    ) as HTMLButtonElement
    await act(async () => close.focus())
    await act(async () => vi.advanceTimersByTime(30000))
    expect(statusRegion()?.textContent).toContain('Đã gửi')
  })

  it('bấm "Đóng thông báo" thì gỡ ngay', async () => {
    await act(async () => api.error('Lỗi'))
    const close = container.querySelector(
      'button[aria-label="Đóng thông báo"]',
    ) as HTMLButtonElement
    await act(async () => close.click())
    expect(alertRegion()?.textContent).toBe('')
  })
})

describe('ToastProvider — nhường chỗ cho thẻ hỗ trợ', () => {
  const rect = (top: number, bottom: number) => new DOMRect(0, top, 300, bottom - top)
  const place = (el: Element, top: number, bottom: number) =>
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect(top, bottom))
  let pane: HTMLElement
  let card: HTMLElement
  const items = () => [...alertRegion()!.children] as HTMLElement[]
  const frame = () => act(async () => vi.advanceTimersByTime(50))
  const hidden = () => items().map((item) => item.className.includes('opacity-0'))
  /** Hiện các thông báo lỗi, mỗi cái cao 60px, xếp từ y=60. */
  async function show(...messages: string[]) {
    await act(async () => messages.forEach((m) => api.error(m)))
    items().forEach((item, i) => place(item, 60 + i * 70, 120 + i * 70))
    await frame()
  }

  beforeEach(() => {
    pane = document.createElement('div')
    card = document.createElement('section')
    card.setAttribute('data-support-card', '')
    pane.appendChild(card)
    document.body.appendChild(pane)
  })
  afterEach(() => pane.remove())

  it('chồng lên thẻ thì ẩn và không chặn bấm, trình đọc màn hình vẫn đọc được', async () => {
    place(card, 100, 500)
    await show('Mất mạng')
    expect(hidden()).toEqual([true])
    expect(items()[0]!.className).toContain('pointer-events-none')
    expect(alertRegion()!.querySelector('button')!.tabIndex).toBe(-1)
    expect(alertRegion()!.textContent).toContain('Mất mạng')
  })

  it('thẻ cuộn đi chỗ khác thì thông báo hiện lại', async () => {
    place(card, 100, 500)
    await show('Mất mạng')
    place(card, 300, 700)
    await frame()
    expect(hidden()).toEqual([false])
    expect(items()[0]!.className).toContain('pointer-events-auto')
  })

  it('chỉ thông báo chồng lên thẻ mới ẩn, thông báo khác vẫn thấy', async () => {
    place(card, 140, 500)
    await show('Hết lượt', 'Mất mạng')
    expect(hidden()).toEqual([false, true])
  })

  it.each([
    ['khuất hẳn trên mép khung', [-300, 90], false],
    ['còn thấy một phần dưới thông báo', [-300, 250], false],
    ['khung nằm ngay dưới thông báo', [80, 400], true],
  ] as const)('thẻ trong khung cuộn, %s', async (_label, [top, bottom], covered) => {
    pane.style.overflow = 'auto'
    place(pane, covered ? 80 : 200, 600)
    place(card, top, bottom)
    await show('Hết lượt')
    expect(hidden()).toEqual([covered])
  })

  it('lúc bị ẩn không tính vào thời gian đọc', async () => {
    place(card, 100, 500)
    await show('Hết lượt')
    await act(async () => vi.advanceTimersByTime(60_000))
    expect(items()).toHaveLength(1)
    place(card, 300, 700)
    await frame()
    await act(async () => vi.advanceTimersByTime(9_000))
    expect(items()).toHaveLength(1)
    await act(async () => vi.advanceTimersByTime(1_500))
    expect(items()).toHaveLength(0)
  })
})
