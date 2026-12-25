import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { collection } from './characters'
import TalkingPortrait from './TalkingPortrait'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const gpu = vi.hoisted(() => ({ draw: vi.fn(), destroy: vi.fn() }))
vi.mock('./renderer.mjs', () => ({ renderer: () => Promise.resolve(gpu) }))

let container: HTMLDivElement
let root: Root
const show = (value: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })
  document.dispatchEvent(new Event('visibilitychange'))
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const canvas = () => container.querySelector('canvas')

beforeEach(async () => {
  vi.useFakeTimers()
  gpu.draw.mockClear()
  gpu.destroy.mockClear()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    {} as unknown as RenderingContext,
  )
  vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8))))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() =>
    root.render(
      <TalkingPortrait
        character={collection[1]}
        state="idle"
        thinking={false}
        fallback={<p>Robot dự phòng</p>}
      />,
    ),
  )
  // Trình vẽ nạp động nên cần vài lượt microtask thật.
  await vi.waitFor(async () => {
    await wait(20)
    expect(container.textContent).toContain('Thử giọng')
  })
})

afterEach(() => {
  show('visible')
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('mất ngữ cảnh đồ hoạ mà không được trả lại thì lùi về Robot kèm báo', async () => {
  canvas()!.dispatchEvent(new Event('webglcontextlost'))
  await wait(3000)
  expect(canvas()).not.toBeNull()
  await wait(2000)
  expect(canvas()).toBeNull()
  expect(container.textContent).toContain('Robot dự phòng')
  expect(container.querySelector('[role="status"]')?.textContent).toBe(
    'Chưa tải được Samurai. Đang dùng Robot.',
  )
  expect(gpu.destroy).toHaveBeenCalledTimes(1)
})

it('được trả lại ngữ cảnh thì giữ nguyên nhân vật', async () => {
  canvas()!.dispatchEvent(new Event('webglcontextlost'))
  await wait(1000)
  canvas()!.dispatchEvent(new Event('webglcontextrestored'))
  await wait(10000)
  expect(canvas()).not.toBeNull()
  expect(gpu.destroy).not.toHaveBeenCalled()
})

it('tab đang ẩn thì chưa lùi, đếm lại từ lúc mở tab', async () => {
  show('hidden')
  canvas()!.dispatchEvent(new Event('webglcontextlost'))
  await wait(60000)
  expect(canvas()).not.toBeNull()
  act(() => show('visible'))
  await wait(3000)
  expect(canvas()).not.toBeNull()
  await wait(2000)
  expect(container.textContent).toContain('Robot dự phòng')
})
