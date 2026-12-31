import { afterEach, expect, it, vi } from 'vitest'
import { capture } from './capture'
afterEach(() => vi.unstubAllGlobals())
function setup() {
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] }
  const getUserMedia = vi.fn(async () => stream)
  const locks = {
    request: (_name: string, _options: unknown, run: (held: boolean) => unknown) => run(true),
  }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, locks })
  return { stop, getUserMedia }
}
it('trả quyền mic đến muộn sau khi hủy, không tạo recorder', async () => {
  const { stop } = setup()
  const init = vi.fn()
  vi.stubGlobal('MediaRecorder', init)
  const c = new AbortController()
  const pending = capture(c.signal, vi.fn())
  c.abort()
  await expect(pending).rejects.toThrow()
  expect(stop).toHaveBeenCalledOnce()
  expect(init).not.toHaveBeenCalled()
})
it('nhả mic khi tạo MediaRecorder thất bại', async () => {
  const { stop } = setup()
  vi.stubGlobal(
    'MediaRecorder',
    class {
      constructor() {
        throw Error('codec')
      }
    },
  )
  await expect(capture(new AbortController().signal, vi.fn())).rejects.toThrow('codec')
  expect(stop).toHaveBeenCalledOnce()
})
it('hai lần dừng chỉ kết thúc một bản ghi và nhả mic một lần', async () => {
  const { stop } = setup()
  const end = vi.fn()
  vi.stubGlobal(
    'MediaRecorder',
    class {
      onstop?: () => void
      ondataavailable?: (event: { data: Blob }) => void
      start() {}
      stop() {
        end()
        this.ondataavailable?.({ data: new Blob(['abc']) })
        this.onstop?.()
      }
    },
  )
  const blob = await capture(new AbortController().signal, (finish) => {
    finish()
    finish()
  })
  expect(blob.size).toBe(3)
  expect(stop).toHaveBeenCalledOnce()
  expect(end).toHaveBeenCalledOnce()
})
