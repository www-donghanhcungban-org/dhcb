import { playingTrack, type SpeechTrack } from '../../../lib/speechTrack'
import { amplitudeShape, mouthAt, type Weights } from './motion.mjs'

// Đo một cửa sổ ngắn đúng tại currentTime. Năng lượng ở các dải tần chỉ ước lượng hình môi.
export function estimateMouth(samples: Float32Array, rate: number, time: number): Weights {
  const start = Math.max(0, Math.floor((time - 0.012) * rate))
  const end = Math.min(samples.length, start + Math.ceil(rate * 0.032))
  if (end <= start) return {}
  let power = 0,
    bass = 0,
    mid = 0,
    treble = 0,
    low = 0,
    middle = 0,
    high = 0,
    hiss = 0
  const alpha = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
  const a = alpha(480),
    b = alpha(1250),
    c = alpha(3150)
  for (let i = start; i < end; i++) {
    const v = samples[i]!
    power += v * v
    bass += a * (v - bass)
    mid += b * (v - mid)
    treble += c * (v - treble)
    low += bass * bass
    middle += (mid - bass) ** 2
    high += (treble - mid) ** 2
    hiss += (v - treble) ** 2
  }
  return amplitudeShape(Math.sqrt(power / (end - start)), low, middle, high, hiss)
}

const decoded = new WeakMap<SpeechTrack, { pcm?: Float32Array; rate: number }>()
export function speechMouth(audio: HTMLAudioElement | null): Weights {
  if (!audio) return {}
  const track = playingTrack(audio)
  if (!track) return {}
  if (track.timeline?.length) return mouthAt(track.timeline, audio.currentTime * 1000)
  // Giải mã tách biệt, chỉ chạy khi có người xem chân dung. Không đấu lại thẻ audio.
  let data = decoded.get(track)
  if (!data) {
    const entry: { pcm?: Float32Array; rate: number } = { rate: 16000 }
    decoded.set(track, entry)
    data = entry
    if (
      typeof OfflineAudioContext !== 'undefined' &&
      audio.duration <= 180 &&
      track.buffer.byteLength <= 8 * 1024 * 1024
    ) {
      try {
        const context = new OfflineAudioContext(1, 1, entry.rate)
        void context
          .decodeAudioData(track.buffer.slice(0))
          .then((result) => {
            entry.rate = result.sampleRate
            entry.pcm = result.getChannelData(0)
          })
          .catch(() => {
            /* Định dạng trình duyệt không giải mã được. Giữ môi nghỉ. */
          })
      } catch {
        /* Thiết bị giới hạn bộ giải mã. TTS vẫn phát bình thường. */
      }
    }
  }
  return data.pcm ? estimateMouth(data.pcm, data.rate, audio.currentTime) : {}
}
