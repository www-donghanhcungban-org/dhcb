import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openLiveCall } from './liveCall'
import type { RealTimeVADOptions } from '@ricky0123/vad-web'
const create = vi.hoisted(() => vi.fn())
vi.mock('@ricky0123/vad-web/dist/real-time-vad.js', () => ({
  MicVAD: { new: create },
}))
const stop = vi.fn()
const track = { stop, addEventListener: vi.fn(), removeEventListener: vi.fn() }
const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
const events = { ready: vi.fn(), begin: vi.fn(() => true), utterance: vi.fn(), end: vi.fn() }
const destroy = vi.fn(async () => {})
const detector = { start: vi.fn(), destroy, listening: true }
const capture = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      async resume() {}
      async close() {}
    },
  )
  capture.mockResolvedValue(stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: capture } })
  create.mockResolvedValue(detector)
})
afterEach(() => {
  window.dispatchEvent(new Event('pagehide'))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('không gửi nhiễu hay đoạn trong lúc bận, đóng khi rời trang', async () => {
  const close = openLiveCall(events)
  await vi.dynamicImportSettled()
  expect(events.ready).toHaveBeenCalledOnce()
  const vad = create.mock.calls[0][0] as RealTimeVADOptions
  vad.onVADMisfire()
  events.begin.mockReturnValueOnce(false)
  vad.onSpeechRealStart()
  vad.onSpeechEnd(new Float32Array(512))
  expect(events.utterance).not.toHaveBeenCalled()
  vad.onSpeechRealStart()
  vad.onSpeechEnd(new Float32Array(512))
  expect(events.utterance).toHaveBeenCalledOnce()
  const wav = new DataView(events.utterance.mock.calls[0]![0] as ArrayBuffer)
  expect(wav.getUint32(0)).toBe(0x52494646) // RIFF
  expect(wav.getUint16(22, true)).toBe(1)
  expect(wav.getUint32(24, true)).toBe(16000)
  expect(wav.getUint16(34, true)).toBe(16)
  expect(wav.getUint32(40, true)).toBe(512 * 2)
  window.dispatchEvent(new Event('pagehide'))
  close()
  vad.onSpeechRealStart()
  expect(events.begin).toHaveBeenCalledTimes(2)
  expect(stop).toHaveBeenCalledOnce()
  expect(destroy).toHaveBeenCalledOnce()
  expect(events.end).toHaveBeenCalledOnce()
})
it('gác máy khi đang chờ quyền vẫn nhả micro cấp muộn', async () => {
  const close = openLiveCall(events)
  close()
  await vi.dynamicImportSettled()
  expect(stop).toHaveBeenCalledOnce()
  expect(create).not.toHaveBeenCalled()
})
it('tắt sau 90 giây im lặng', async () => {
  openLiveCall(events)
  await vi.dynamicImportSettled()
  vi.advanceTimersByTime(90000)
  expect(events.end).toHaveBeenCalledWith(expect.stringContaining('90 giây'))
  expect(stop).toHaveBeenCalledOnce()
})
