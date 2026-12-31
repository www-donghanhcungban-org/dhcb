// xSpeech.ts — gọi một hoặc nhiều máy chủ giọng nói tự vận hành X-STT-TTS qua HTTP.
// CHỈ chạy ở server. Mặc định TẮT: phải khai báo X_SPEECH_SERVERS và bật cờ X_SPEECH_STT/TTS=1.
// Mọi lỗi trả `null` để nơi gọi dùng nhà cung cấp hiện hữu — tính năng này không được làm hỏng gì.

import { z } from 'zod'

export type XSpeechLang = 'en' | 'vi'
export type XSpeechGender = 'female' | 'male'

// Hạn chung cho cả lượt, kể cả khi phải đổi máy: người học không chờ lâu hơn vì có nhiều máy.
const STT_TIMEOUT_MS = 6_000
const TTS_TIMEOUT_MS = 20_000
/** Máy vừa lỗi được bỏ qua chừng này, để lượt sau không phải chờ lại đúng máy đó. */
const REST_MS = 30_000
export const MAX_X_TTS_CHARS = 200

/** Bốn giọng chính chủ dự án chọn (tên khai báo ở X-STT-TTS). */
const VOICES: Record<XSpeechLang, Record<XSpeechGender, string>> = {
  vi: { female: 'my-duyen', male: 'bao-an' },
  en: { female: 'anna', male: 'joseph' },
}

const TranscriptSchema = z.object({ text: z.string() })

interface Server {
  origin: string
  key: string
}

// Trạng thái theo địa chỉ, riêng từng tiến trình PM2.
const active = new Map<string, number>()
const restUntil = new Map<string, number>()

/**
 * Đọc `X_SPEECH_SERVERS`: các cặp `địa-chỉ|khoá` cách nhau bằng khoảng trắng. Bản ghi giọng nói đi qua mạng phải
 * được mã hoá, nên `http` chỉ được nhận cho chính máy này.
 */
export function parseServers(value: string): Server[] {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((entry) => {
      const at = entry.indexOf('|')
      const key = entry.slice(at + 1)
      const url = at > 0 && key ? URL.parse(entry.slice(0, at)) : null
      const local = url?.hostname === '127.0.0.1' || url?.hostname === 'localhost'
      if (url?.protocol === 'https:' || (url?.protocol === 'http:' && local)) {
        return [{ origin: url.origin, key }]
      }
      console.warn('[x-speech] bỏ qua một mục X_SPEECH_SERVERS sai (cần https://máy|khoá)')
      return []
    })
}

/** Máy ít việc nhất trước; cùng số việc thì theo thứ tự khai báo. Máy vừa lỗi xếp cuối. */
function ordered(servers: Server[]): Server[] {
  const now = Date.now()
  const rank = ({ origin }: Server): number =>
    (active.get(origin) ?? 0) + ((restUntil.get(origin) ?? 0) > now ? 1_000 : 0)
  return [...servers].sort((a, b) => rank(a) - rank(b))
}

// Giới hạn cả khi máy trả theo từng phần hoặc không khai báo kích thước.
// 8 MiB đủ hơn 170 giây PCM mono 24 kHz, 16 bit cho tối đa 200 ký tự.
async function readBytes(res: Response, limit: number): Promise<ArrayBuffer> {
  if (!res.body) throw new Error('empty response')
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        void reader.cancel().catch(() => {})
        throw new Error('speech response too large')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const out = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out.buffer
}

async function ask<T>(
  kind: 'STT' | 'TTS',
  path: string,
  body: FormData | string,
  timeoutMs: number,
  read: (res: Response) => Promise<T>,
): Promise<T | null> {
  if (process.env[`X_SPEECH_${kind}`] !== '1') return null
  const servers = parseServers(process.env.X_SPEECH_SERVERS ?? '')
  if (!servers.length) return null
  const signal = AbortSignal.timeout(timeoutMs)
  for (const { origin, key } of ordered(servers)) {
    if (signal.aborted) break
    const headers: Record<string, string> = { Authorization: `Bearer ${key}` }
    if (typeof body === 'string') headers['Content-Type'] = 'application/json'
    active.set(origin, (active.get(origin) ?? 0) + 1)
    try {
      const res = await fetch(`${origin}/v1/audio/${path}`, {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal,
      })
      if (!res.ok) {
        void res.body?.cancel().catch(() => {})
        throw new Error(`HTTP ${res.status}`)
      }
      const result = await read(res)
      restUntil.delete(origin)
      return result
    } catch {
      restUntil.set(origin, Date.now() + REST_MS)
    } finally {
      active.set(origin, (active.get(origin) ?? 1) - 1)
    }
  }
  // Không ghi nội dung lỗi: thông báo có thể chứa địa chỉ máy chủ.
  console.warn('[x-speech] không máy nào dùng được, chuyển sang nhà cung cấp')
  return null
}

/** Nhận dạng bằng X-STT-TTS. `null` = tắt, bận, lỗi hoặc nghe ra rỗng. */
export async function transcribeX(
  audio: ArrayBuffer,
  mime: string,
  lang: XSpeechLang,
): Promise<string | null> {
  if (process.env.X_SPEECH_STT !== '1') return null
  const form = new FormData()
  form.set('file', new Blob([audio], { type: mime }), 'audio')
  form.set('language', lang)
  const text = await ask('STT', 'transcriptions', form, STT_TIMEOUT_MS, async (res) =>
    TranscriptSchema.parse(
      JSON.parse(new TextDecoder().decode(await readBytes(res, 64 * 1024))),
    ).text.trim(),
  )
  return text || null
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
  return ask('TTS', 'speech', body, TTS_TIMEOUT_MS, async (res) => {
    const audio = await readBytes(res, 8 * 1024 * 1024)
    const bytes = Buffer.from(audio)
    if (
      bytes.length <= 44 ||
      bytes.toString('latin1', 0, 4) !== 'RIFF' ||
      bytes.toString('latin1', 8, 12) !== 'WAVE' ||
      bytes.readUInt32LE(4) + 8 !== bytes.length
    )
      throw new Error('invalid WAV')
    return audio
  })
}
