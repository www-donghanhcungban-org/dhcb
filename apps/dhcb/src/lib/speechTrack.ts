import type { VisemeFrame } from './viseme'

// Mỗi lượt phát có URL blob riêng, kể cả khi dùng lại thẻ audio đã mở khoá trên iOS.
// Không đổi đường phát, tốc độ, quyền micro hoặc các callback của trình phát.
export interface SpeechTrack {
  src: string
  timeline: VisemeFrame[] | null
  buffer: ArrayBuffer
  vietnameseText?: string
}

const tracks = new WeakMap<HTMLAudioElement, SpeechTrack>()

export function bindSpeechTrack(
  audio: HTMLAudioElement,
  src: string,
  timeline: VisemeFrame[] | null,
  buffer: ArrayBuffer,
  vietnameseText?: string,
) {
  tracks.set(audio, { src, timeline, buffer, vietnameseText })
}

export function clearSpeechTrack(audio: HTMLAudioElement, src?: string) {
  if (src === undefined || tracks.get(audio)?.src === src) tracks.delete(audio)
}

export function playingTrack(audio: HTMLAudioElement) {
  const track = tracks.get(audio)
  if (
    !track ||
    audio.paused ||
    audio.ended ||
    audio.error ||
    audio.readyState < 2 ||
    audio.currentSrc !== track.src ||
    audio.src !== track.src
  )
    return null
  return track
}
