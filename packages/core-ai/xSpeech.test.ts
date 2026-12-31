import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { synthesizeX, transcribeX } from './xSpeech'

const audio = new Uint8Array([1, 2, 3]).buffer
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('X_SPEECH_URL', 'http://127.0.0.1:8766')
  vi.stubEnv('X_SPEECH_API_KEY', 'khoa-thu')
  vi.stubEnv('X_SPEECH_STT', '1')
  vi.stubEnv('X_SPEECH_TTS', '1')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('X-STT-TTS', () => {
  it('cờ tắt hoặc thiếu địa chỉ, khoá thì không gọi gì', async () => {
    vi.stubEnv('X_SPEECH_STT', '')
    vi.stubEnv('X_SPEECH_API_KEY', '')
    expect(await transcribeX(audio, 'audio/webm', 'vi')).toBeNull()
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
    vi.stubEnv('X_SPEECH_API_KEY', 'khoa-thu')
    vi.stubEnv('X_SPEECH_URL', '')
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('gửi bản ghi kèm ngôn ngữ và khoá, trả văn bản đã cắt khoảng trắng', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ text: ' xin chào ' }))
    expect(await transcribeX(audio, 'audio/webm', 'vi')).toBe('xin chào')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe('http://127.0.0.1:8766/v1/audio/transcriptions')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer khoa-thu')
    const form = init?.body as FormData
    expect(form.get('language')).toBe('vi')
    expect((form.get('file') as Blob).type).toBe('audio/webm')
  })

  it.each([
    ['vi', 'female', 'my-duyen'],
    ['vi', 'male', 'bao-an'],
    ['en', 'female', 'anna'],
    ['en', 'male', 'joseph'],
  ] as const)('%s %s đọc bằng giọng %s', async (lang, gender, voice) => {
    fetchMock.mockResolvedValueOnce(new Response('RIFF....'))
    expect((await synthesizeX('một\n hai', lang, gender))?.byteLength).toBe(8)
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toMatchObject({
      voice,
      input: 'một hai',
      response_format: 'wav',
    })
  })

  it('lỗi mạng, mã lỗi, rỗng hoặc sai định dạng đều về null', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await transcribeX(audio, 'audio/webm', 'vi')).toBeNull()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }))
    expect(await transcribeX(audio, 'audio/webm', 'vi')).toBeNull()
    fetchMock.mockResolvedValueOnce(Response.json({ text: '  ' }))
    expect(await transcribeX(audio, 'audio/webm', 'vi')).toBeNull()
    fetchMock.mockResolvedValueOnce(Response.json({ error: 'x' }))
    expect(await transcribeX(audio, 'audio/webm', 'vi')).toBeNull()
    fetchMock.mockResolvedValueOnce(new Response('khong phai wav'))
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }))
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
  })

  it('văn bản rỗng hoặc quá 200 ký tự không được gửi đi', async () => {
    expect(await synthesizeX(' ', 'vi', 'female')).toBeNull()
    expect(await synthesizeX('a'.repeat(201), 'vi', 'female')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
