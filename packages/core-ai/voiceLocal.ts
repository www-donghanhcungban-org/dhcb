// voiceLocal.ts — gọi dịch vụ giọng nói chạy ngay trên VPS (services/voice) qua Unix socket.
// CHỈ chạy ở server. Mặc định TẮT: phải đặt VOICE_LOCAL_SOCKET và bật cờ VOICE_LOCAL_STT/TTS=1.
// Mọi lỗi trả `null` để nơi gọi dùng nhà cung cấp hiện hữu — tính năng này không được làm hỏng gì.

import { request } from 'node:http'

export type VoiceLocalLang = 'en' | 'vi'

const STT_TIMEOUT_MS = 6_000
const TTS_TIMEOUT_MS = 20_000
// Trần của worker (services/voice/worker.py): 30 giây PCM 16 kHz và 200 ký tự.
const MAX_PCM_BYTES = 960_000
const MIN_PCM_BYTES = 320
export const MAX_LOCAL_TTS_CHARS = 200
const MAX_REPLY_BYTES = 8_000_000

// Worker xử lý tuần tự: mỗi tiến trình PM2 chỉ giữ 1 lượt, lượt thừa đi thẳng nhà cung cấp.
let busy = false

function socketFor(kind: 'STT' | 'TTS'): string | null {
  if (process.env[`VOICE_LOCAL_${kind}`] !== '1') return null
  return process.env.VOICE_LOCAL_SOCKET || null
}

function post(
  socketPath: string,
  path: string,
  body: Uint8Array,
  timeoutMs: number,
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    const req = request(
      {
        socketPath,
        path,
        method: 'POST',
        headers: { 'content-length': body.byteLength },
        signal: AbortSignal.timeout(timeoutMs),
      },
      (res) => {
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_REPLY_BYTES) req.destroy()
          else chunks.push(chunk)
        })
        res.on('error', () => resolve(null))
        res.on('end', () =>
          resolve(res.statusCode === 200 && res.complete ? Buffer.concat(chunks) : null),
        )
      },
    )
    req.on('error', () => resolve(null))
    req.on('close', () => resolve(null))
    req.end(body)
  })
}

async function exclusive(job: () => Promise<Buffer | null>): Promise<Buffer | null> {
  if (busy) return null
  busy = true
  try {
    const reply = await job()
    if (!reply) console.warn('[voice-local] không dùng được, chuyển sang nhà cung cấp')
    return reply
  } finally {
    busy = false
  }
}

/** Lấy PCM16LE mono 16 kHz từ file WAV. Định dạng khác trả `null`. */
export function pcmFromWav(audio: ArrayBuffer): Uint8Array | null {
  const buf = Buffer.from(audio)
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF') return null
  if (buf.toString('ascii', 8, 12) !== 'WAVE') return null
  let formatOk = false
  for (let at = 12; at + 8 <= buf.length;) {
    const id = buf.toString('ascii', at, at + 4)
    const size = buf.readUInt32LE(at + 4)
    const start = at + 8
    if (start + size > buf.length) return null
    if (id === 'fmt ' && size >= 16) {
      formatOk =
        buf.readUInt16LE(start) === 1 && // PCM
        buf.readUInt16LE(start + 2) === 1 && // mono
        buf.readUInt32LE(start + 4) === 16_000 &&
        buf.readUInt16LE(start + 14) === 16
    }
    if (id === 'data') {
      const ok = formatOk && size >= MIN_PCM_BYTES && size <= MAX_PCM_BYTES && size % 2 === 0
      return ok ? buf.subarray(start, start + size) : null
    }
    at = start + size + (size % 2) // khối lẻ byte được đệm 1 byte
  }
  return null
}

/** Nhận dạng tại máy. `null` = tắt, không hợp định dạng, bận, lỗi hoặc nghe ra rỗng. */
export async function transcribeLocal(
  audio: ArrayBuffer,
  lang: VoiceLocalLang,
): Promise<string | null> {
  const socket = socketFor('STT')
  if (!socket) return null
  const pcm = pcmFromWav(audio)
  if (!pcm) return null
  const reply = await exclusive(() => post(socket, `/stt/${lang}`, pcm, STT_TIMEOUT_MS))
  return reply?.toString('utf8').trim() || null
}

/** Đọc văn bản tại máy, trả WAV. `null` = tắt, quá dài, bận hoặc lỗi. */
export async function synthesizeLocal(
  text: string,
  lang: VoiceLocalLang,
): Promise<ArrayBuffer | null> {
  const socket = socketFor('TTS')
  if (!socket) return null
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean || clean.length > MAX_LOCAL_TTS_CHARS) return null
  const reply = await exclusive(() =>
    post(socket, `/tts/${lang}`, Buffer.from(clean), TTS_TIMEOUT_MS),
  )
  if (!reply || reply.toString('ascii', 0, 4) !== 'RIFF') return null
  return new Uint8Array(reply).buffer
}
