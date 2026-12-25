import type { Page } from '@playwright/test'

// Micro giả: getUserMedia trả stream rỗng, MediaRecorder giả phát 1 blob khi dừng.
export async function fakeMic(page: Page) {
  await page.addInitScript(() => {
    const stream = { getTracks: () => [{ stop() {} }] }
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => stream },
    })
    // Giống MediaRecorder thật: stop() khi đã "inactive" thì ném lỗi, onstop chỉ bắn MỘT lần.
    class FakeRecorder {
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      state: 'inactive' | 'recording' = 'inactive'
      static isTypeSupported() {
        return true
      }
      start() {
        this.state = 'recording'
      }
      stop() {
        if (this.state === 'inactive') throw new DOMException('inactive', 'InvalidStateError')
        this.state = 'inactive'
        setTimeout(() => {
          this.ondataavailable?.({ data: new Blob(['x'], { type: 'audio/webm' }) })
          this.onstop?.()
        }, 0)
      }
    }
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeRecorder })
  })
}
