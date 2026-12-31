import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { pcmFromWav, synthesizeLocal, transcribeLocal } from './voiceLocal'

function wav(pcmBytes: number, rate = 16_000): ArrayBuffer {
  const b = Buffer.alloc(44 + pcmBytes)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + pcmBytes, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(pcmBytes, 40)
  return new Uint8Array(b).buffer
}

describe('pcmFromWav', () => {
  it('lấy đúng phần PCM của WAV 16 kHz mono', () => {
    expect(pcmFromWav(wav(640))?.byteLength).toBe(640)
  })

  it('từ chối định dạng khác, quá ngắn, quá dài hoặc bị cắt cụt', () => {
    expect(pcmFromWav(wav(640, 48_000))).toBeNull()
    expect(pcmFromWav(wav(100))).toBeNull()
    expect(pcmFromWav(wav(960_002))).toBeNull()
    expect(pcmFromWav(wav(640).slice(0, 100))).toBeNull()
    expect(pcmFromWav(new TextEncoder().encode('webm').buffer)).toBeNull()
  })
})

describe('gọi dịch vụ qua socket', () => {
  let dir: string
  let server: Server
  let status = 200
  let reply: Buffer = Buffer.from('xin chào')
  let hold: Promise<void> | null = null
  const paths: string[] = []

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'voice-'))
    server = createServer((req, res) => {
      paths.push(req.url ?? '')
      req.resume()
      req.on('end', async () => {
        await hold
        res.writeHead(status).end(reply)
      })
    })
    await new Promise<void>((done) => server.listen(join(dir, 's'), done))
  })
  afterAll(async () => {
    await new Promise((done) => server.close(done))
    rmSync(dir, { recursive: true, force: true })
  })
  beforeEach(() => {
    status = 200
    reply = Buffer.from('xin chào')
    hold = null
    paths.length = 0
    vi.stubEnv('VOICE_LOCAL_SOCKET', join(dir, 's'))
    vi.stubEnv('VOICE_LOCAL_STT', '1')
    vi.stubEnv('VOICE_LOCAL_TTS', '1')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('cờ tắt thì không gọi gì', async () => {
    vi.stubEnv('VOICE_LOCAL_STT', '')
    vi.stubEnv('VOICE_LOCAL_TTS', '0')
    expect(await transcribeLocal(wav(640), 'vi')).toBeNull()
    expect(await synthesizeLocal('chào', 'vi')).toBeNull()
    expect(paths).toEqual([])
  })

  it('nhận dạng và đọc đúng đường dẫn theo ngôn ngữ', async () => {
    expect(await transcribeLocal(wav(640), 'vi')).toBe('xin chào')
    reply = Buffer.from('RIFF....')
    expect((await synthesizeLocal('hello', 'en'))?.byteLength).toBe(8)
    expect(paths).toEqual(['/stt/vi', '/tts/en'])
  })

  it('lỗi, rỗng hoặc trả sai định dạng đều về null', async () => {
    status = 502
    expect(await transcribeLocal(wav(640), 'vi')).toBeNull()
    status = 200
    reply = Buffer.from('  ')
    expect(await transcribeLocal(wav(640), 'vi')).toBeNull()
    expect(await synthesizeLocal('chào', 'vi')).toBeNull()
  })

  it('socket không tồn tại thì về null', async () => {
    vi.stubEnv('VOICE_LOCAL_SOCKET', join(dir, 'khong-co'))
    expect(await transcribeLocal(wav(640), 'vi')).toBeNull()
  })

  it('văn bản quá 200 ký tự không được gửi đi', async () => {
    expect(await synthesizeLocal('a'.repeat(201), 'vi')).toBeNull()
    expect(paths).toEqual([])
  })

  it('đang bận thì lượt sau bỏ qua ngay, xong lại nhận tiếp', async () => {
    let release = () => {}
    hold = new Promise<void>((done) => (release = done))
    const first = transcribeLocal(wav(640), 'vi')
    expect(await transcribeLocal(wav(640), 'vi')).toBeNull()
    release()
    expect(await first).toBe('xin chào')
    hold = null
    expect(await transcribeLocal(wav(640), 'vi')).toBe('xin chào')
  })
})
