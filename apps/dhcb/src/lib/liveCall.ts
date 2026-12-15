// Mỗi phiên tự sở hữu stream, AudioContext và Silero. Không lưu PCM, không tải
// mô hình hoặc xin quyền trước khi người dùng chủ động nhấn Gọi.
import type { MicVAD } from '@ricky0123/vad-web/dist/real-time-vad.js'
import { voiceAssetRoot } from './voiceAssetRoot'

export type LiveEvents = {
  ready(): void
  // Chấp nhận đoạn mới khi rảnh hoặc đang đọc. Không xếp hàng tiếng nền.
  begin(): boolean
  utterance(wav: ArrayBuffer): void
  end(message: string): void
}

// vad-web 0.0.31: destroy() đòi có audio node, kể cả khi huỷ trong lúc
// tải model. Giải phóng riêng phiên ONNX nếu chưa kịp nối audio node.
async function dispose(vad: MicVAD) {
  try {
    await vad.destroy()
  } catch {
    const pending = vad as unknown as { model?: { release?: () => Promise<void> } }
    await pending.model?.release?.().catch(() => {})
  }
}

export function openLiveCall(events: LiveEvents) {
  let closed = false
  let stream: MediaStream | undefined
  let context: AudioContext | undefined
  let detector: MicVAD | undefined
  let accepted = false
  let idle: ReturnType<typeof setTimeout>
  let continuous: ReturnType<typeof setTimeout>
  const limit = setTimeout(() => finish('Đã kết thúc sau 10 phút. Bạn có thể gọi lại.'), 600_000)
  const hidden = () => {
    if (document.hidden) finish('Đã tắt micro khi bạn rời màn hình.')
  }
  const disconnected = () => finish('Micro đã ngắt kết nối.')
  const pageHide = () => finish('Đã kết thúc cuộc gọi.')
  function close() {
    if (closed) return
    closed = true
    clearTimeout(limit)
    clearTimeout(idle)
    clearTimeout(continuous)
    document.removeEventListener('visibilitychange', hidden)
    window.removeEventListener('pagehide', pageHide)
    stream?.getTracks().forEach((track) => {
      track.removeEventListener('ended', disconnected)
      track.stop()
    })
    if (detector) void dispose(detector)
    void context?.close().catch(() => {})
  }
  function finish(message: string) {
    if (closed) return
    close()
    events.end(message)
  }
  function resetIdle() {
    clearTimeout(idle)
    idle = setTimeout(() => finish('Đã tắt micro sau 90 giây không có lời nói.'), 90_000)
  }
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('pagehide', pageHide)
  async function start() {
    if (document.hidden || !navigator.mediaDevices?.getUserMedia || !window.AudioContext)
      throw Error('unsupported')
    context = new AudioContext()
    // Mở khoá phát âm thanh trong chính sự kiện chạm. Tải VAD song song với xin quyền.
    const capture = navigator.mediaDevices
      .getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((value) => {
        if (closed) {
          value.getTracks().forEach((t) => t.stop())
          return
        }
        stream = value
        for (const track of value.getAudioTracks()) track.addEventListener('ended', disconnected)
      })
    // Điểm vào chung còn kéo NonRealTimeVAD và bản ONNX đầy đủ vào cuộc gọi.
    const [{ MicVAD }, { encodeWAV }] = await Promise.all([
      import('@ricky0123/vad-web/dist/real-time-vad.js'),
      import('@ricky0123/vad-web/dist/utils.js'),
      capture,
      context.resume(),
    ])
    if (closed || !stream) return
    const source = stream
    const vad = await MicVAD.new({
      model: 'v5',
      baseAssetPath: voiceAssetRoot,
      onnxWASMBasePath: voiceAssetRoot,
      ortConfig: (ort) => {
        ort.env.wasm.numThreads = 1
        ort.env.wasm.proxy = false
      },
      audioContext: context,
      getStream: async () => source,
      startOnLoad: false,
      preSpeechPadMs: 288,
      redemptionMs: 544,
      minSpeechMs: 256,
      positiveSpeechThreshold: 0.65,
      negativeSpeechThreshold: 0.35,
      submitUserSpeechOnPause: false,
      onSpeechRealStart() {
        if (closed) return
        clearTimeout(idle)
        continuous = setTimeout(
          () => finish('Đoạn nói quá dài. Hãy gọi lại và nghỉ giữa các câu.'),
          45_000,
        )
        accepted = events.begin()
      },
      onSpeechEnd(samples) {
        if (closed) return
        clearTimeout(continuous)
        resetIdle()
        if (!accepted) return
        accepted = false
        events.utterance(encodeWAV(samples, 1, 16000, 1, 16))
      },
      onVADMisfire() {
        if (closed) return
        clearTimeout(continuous)
        if (accepted) finish('Chưa nghe rõ. Hãy thử gọi lại.')
      },
    })
    if (closed) return dispose(vad)
    try {
      await vad.start()
    } catch (error) {
      void dispose(vad)
      throw error
    }
    if (closed) return dispose(vad)
    detector = vad
    if (!vad.listening || vad.errored || context.state !== 'running') throw Error('vad')
    resetIdle()
    events.ready()
  }
  idle = setTimeout(() => finish('Chờ micro quá lâu. Bạn có thể thử lại.'), 45_000)
  void start().catch((error) =>
    finish(
      error instanceof Error && error.name === 'NotAllowedError'
        ? 'Cần quyền micro để gọi. Bạn vẫn có thể nhắn tin.'
        : 'Không khởi động được cuộc gọi. Hãy thử nhấn để nói hoặc nhắn tin.',
    ),
  )
  return close
}
