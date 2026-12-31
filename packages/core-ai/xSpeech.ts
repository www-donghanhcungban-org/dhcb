// xSpeech.ts — gọi máy chủ giọng nói tự vận hành X-STT-TTS qua HTTP nội bộ.
// CHỈ chạy ở server. Mặc định TẮT: phải đặt X_SPEECH_URL, X_SPEECH_API_KEY và bật cờ X_SPEECH_STT/TTS=1.
// Mọi lỗi trả `null` để nơi gọi dùng nhà cung cấp hiện hữu — tính năng này không được làm hỏng gì.

import { z } from 'zod'

export type XSpeechLang = 'en' | 'vi'
export type XSpeechGender = 'female' | 'male'

const STT_TIMEOUT_MS = 6_000
const TTS_TIMEOUT_MS = 20_000
export const MAX_X_TTS_CHARS = 200

/** Bốn giọng chính chủ dự án chọn (tên khai báo ở X-STT-TTS). */
const VOICES: Record<XSpeechLang, Record<XSpeechGender, string>> = {
  vi: { female: 'my-duyen', male: 'bao-an' },
  en: { female: 'anna', male: 'joseph' },
}

const TranscriptSchema = z.object({ text: z.string() })

async function post(
  kind: 'STT' | 'TTS',
  path: string,
  body: FormData | string,
  timeoutMs: number,
): Promise<Response | null> {
  const base = process.env.X_SPEECH_URL
  const key = process.env.X_SPEECH_API_KEY
  if (process.env[`X_SPEECH_${kind}`] !== '1' || !base || !key) return null
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` }
  if (typeof body === 'string') headers['Content-Type'] = 'application/json'
  const res = await fetch(new URL(`/v1/audio/${path}`, base), {
    method: 'POST',
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

/** Không ghi nội dung lỗi: thông báo có thể chứa địa chỉ máy chủ. */
function unavailable(): null {
  console.warn('[x-speech] không dùng được, chuyển sang nhà cung cấp')
  return null
}

/** Nhận dạng bằng X-STT-TTS. `null` = tắt, bận, lỗi hoặc nghe ra rỗng. */
export async function transcribeX(
  audio: ArrayBuffer,
  mime: string,
  lang: XSpeechLang,
): Promise<string | null> {
  const form = new FormData()
  form.set('file', new Blob([audio], { type: mime }), 'audio')
  form.set('language', lang)
  try {
    const res = await post('STT', 'transcriptions', form, STT_TIMEOUT_MS)
    return res && (TranscriptSchema.parse(await res.json()).text.trim() || null)
  } catch {
    return unavailable()
  }
}

/** Đọc văn bản bằng X-STT-TTS, trả WAV. `null` = tắt, quá dài, bận hoặc lỗi. */
export async function synthesizeX(
  text: string,
  lang: XSpeechLang,
  gender: XSpeechGender,
): Promise<ArrayBuffer | null> {
  const input = text.replace(/\s+/g, ' ').trim()
  if (!input || input.length > MAX_X_TTS_CHARS) return null
  const body = JSON.stringify({
    model: 'x-tts',
    voice: VOICES[lang][gender],
    input,
    response_format: 'wav',
  })
  try {
    const res = await post('TTS', 'speech', body, TTS_TIMEOUT_MS)
    if (!res) return null
    const audio = await res.arrayBuffer()
    const isWav = Buffer.from(audio).toString('latin1', 0, 4) === 'RIFF'
    return isWav ? audio : unavailable()
  } catch {
    return unavailable()
  }
}
