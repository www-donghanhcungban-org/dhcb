import type { VisemeFrame } from '../../../lib/viseme'
import { vietnameseCues } from './vietnameseCues'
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

type DecodedSpeech = { pcm?: Float32Array; rate: number; cues?: VisemeFrame[] }
const decoded = new WeakMap<SpeechTrack, DecodedSpeech>()
export function speechMouth(audio: HTMLAudioElement | null): Weights {
  if (!audio) return {}
  const track = playingTrack(audio)
  if (!track) return {}
  const timeline = track.timeline?.length ? track.timeline : undefined
  // Giải mã tách biệt, chỉ chạy khi có người xem chân dung. Không đấu lại thẻ audio.
  let data = decoded.get(track)
  if (!data) {
    const entry: DecodedSpeech = { rate: 16000 }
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
            if (!timeline && track.vietnameseText)
              entry.cues = vietnameseCues(track.vietnameseText, entry.pcm, entry.rate)
          })
          .catch(() => {
            /* Định dạng trình duyệt không giải mã được. Giữ môi nghỉ. */
          })
      } catch {
        /* Thiết bị giới hạn bộ giải mã. TTS vẫn phát bình thường. */
      }
    }
  }
  const cues = timeline ?? data.cues
  return articulation(data.pcm, data.rate, audio.currentTime, cues)
}

// Mốc quyết định tư thế, âm lượng điều chỉnh độ mở và điểm nhấn. Không dùng
// đồng hồ của vòng vẽ để suy đoán tốc độ phát audio.
export function articulation(
  pcm: Float32Array | undefined,
  rate: number,
  time: number,
  cues?: VisemeFrame[],
): Weights {
  const mouth = cues?.length ? mouthAt(cues, time * 1000) : undefined
  if (!pcm) return mouth ?? {}
  const volume = (t: number) => {
    const start = Math.max(0, Math.round(t * rate) - Math.round(rate * 0.02))
    const end = Math.min(pcm.length, start + Math.round(rate * 0.04))
    let sum = 0
    for (let i = start; i < end; i += 2) sum += pcm[i]! ** 2
    return Math.min(
      1,
      Math.max(
        0,
        (20 * Math.log10(Math.sqrt(sum / Math.max(1, (end - start) / 2)) + 1e-7) + 53) / 34,
      ),
    )
  }
  const energy = volume(time)
  const onset = Math.max(0, volume(time + 0.045) - volume(time - 0.082))
  if (!mouth) {
    const acoustic = estimateMouth(pcm, rate, time)
    // Lọc phản ứng hàm thái quá khi âm lượng lớn nhưng không có mốc môi.
    return { ...acoustic, jawOpen: (acoustic.jawOpen ?? 0) * (0.61 + 0.2 * energy), energy, onset }
  }
  // Giữ phụ âm yếu, kể cả khi tín hiệu nhỏ hơn nguyên âm.
  const jawOpen = (mouth.jawOpen ?? 0) * (0.48 + 0.52 * energy)
  return { ...mouth, jawOpen, energy, onset }
}
