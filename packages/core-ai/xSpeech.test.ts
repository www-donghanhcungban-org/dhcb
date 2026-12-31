import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseServers, synthesizeX, transcribeX } from './xSpeech'

// WAV PCM mono 8 kHz, một mẫu 16 bit.
const wav = Buffer.from(
  '524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000',
  'hex',
)
const audio = new Uint8Array([1, 2, 3]).buffer
const fetchMock = vi.fn<typeof fetch>()
const text = (value: string): Response => Response.json({ text: value })
const hear = (): Promise<string | null> => transcribeX(audio, 'audio/webm', 'vi')
/** Các máy đã được gọi, theo thứ tự. */
const hosts = (): string[] => fetchMock.mock.calls.map(([url]) => new URL(String(url)).host)

// Mỗi ca dùng tên máy riêng vì trạng thái nghỉ được giữ theo máy.
let n = 0
let a = ''
let b = ''

beforeEach(() => {
  n += 1
  a = `a${n}.example.org`
  b = `b${n}.example.org`
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('X_SPEECH_SERVERS', `https://${a}|khoa-a\n https://${b}|khoa-b`)
  vi.stubEnv('X_SPEECH_STT', '1')
  vi.stubEnv('X_SPEECH_TTS', '1')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('danh sách máy', () => {
  it('chỉ nhận https, hoặc http của chính máy này, có kèm khoá', () => {
    const good = 'https://x.example.org/|k1 http://127.0.0.1:8766|k2 http://localhost:1|k3'
    expect(parseServers(good)).toEqual([
      { origin: 'https://x.example.org', key: 'k1' },
      { origin: 'http://127.0.0.1:8766', key: 'k2' },
      { origin: 'http://localhost:1', key: 'k3' },
    ])
    expect(console.warn).not.toHaveBeenCalled()
    expect(
      parseServers(
        'http://x.example.org|k https://x.example.org https://x.example.org| |k ftp://x|k',
      ),
    ).toEqual([])
    expect(vi.mocked(console.warn).mock.calls.join()).not.toContain('example')
    expect(parseServers(' ')).toEqual([])
  })
})

describe('gọi một máy', () => {
  it('cờ tắt hoặc chưa khai báo máy thì không gọi gì', async () => {
    vi.stubEnv('X_SPEECH_STT', '')
    expect(await hear()).toBeNull()
    vi.stubEnv('X_SPEECH_SERVERS', '')
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('gửi bản ghi kèm ngôn ngữ và khoá, trả văn bản đã cắt khoảng trắng', async () => {
    fetchMock.mockResolvedValueOnce(text(' xin chào '))
    expect(await hear()).toBe('xin chào')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`https://${a}/v1/audio/transcriptions`)
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer khoa-a')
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
    fetchMock.mockResolvedValueOnce(new Response(wav))
    expect((await synthesizeX('một\n hai', lang, gender))?.byteLength).toBe(wav.length)
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toMatchObject({
      voice,
      input: 'một hai',
      response_format: 'wav',
    })
  })

  it.each(['RIFF....', 'RIFF....WEBP', wav.subarray(0, -1)])(
    'bỏ phản hồi sai hoặc cụt và thử máy kế (%#)',
    async (bad) => {
      fetchMock.mockResolvedValueOnce(new Response(bad)).mockResolvedValueOnce(new Response(wav))
      expect(await synthesizeX('chào', 'vi', 'female')).toEqual(Uint8Array.from(wav).buffer)
      expect(hosts()).toEqual([a, b])
    },
  )

  it('huỷ luồng nhận dạng quá lớn kể cả khi không có Content-Length', async () => {
    const cancel = vi.fn()
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(65536))
        controller.enqueue(new Uint8Array(1))
      },
      cancel,
    })
    fetchMock.mockResolvedValueOnce(new Response(body)).mockResolvedValueOnce(text('ok'))
    expect(await hear()).toBe('ok')
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('văn bản rỗng hoặc quá 200 ký tự không được gửi đi', async () => {
    expect(await synthesizeX(' ', 'vi', 'female')).toBeNull()
    expect(await synthesizeX('a'.repeat(201), 'vi', 'female')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('chia việc cho nhiều máy', () => {
  it('lượt đang chạy ở máy đầu thì lượt sau sang máy kế', async () => {
    let release: (res: Response) => void = () => {}
    fetchMock.mockReturnValueOnce(new Promise((done) => (release = done)))
    fetchMock.mockResolvedValueOnce(text('hai'))
    const first = hear()
    expect(await hear()).toBe('hai')
    release(text('một'))
    expect(await first).toBe('một')
    expect(hosts()).toEqual([a, b])
  })

  it.each([
    { name: 'mất kết nối', broken: () => Promise.reject(new TypeError('fetch failed')) },
    { name: 'bận', broken: () => Promise.resolve(new Response('', { status: 429 })) },
    { name: 'trả sai dạng', broken: () => Promise.resolve(Response.json({ error: 'x' })) },
  ])('máy đầu $name thì sang máy kế và cho máy đó nghỉ', async ({ broken }) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    fetchMock.mockImplementationOnce(broken)
    fetchMock.mockImplementation(() => Promise.resolve(text('nghe được')))
    expect(await hear()).toBe('nghe được')
    expect(await hear()).toBe('nghe được')
    expect(hosts()).toEqual([a, b, b])
    vi.advanceTimersByTime(30_001)
    await hear()
    expect(hosts().at(-1)).toBe(a)
  })

  it('nghe ra rỗng là kết quả, không hỏi máy khác', async () => {
    fetchMock.mockResolvedValueOnce(text('  '))
    expect(await hear()).toBeNull()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('mọi máy hỏng thì về null, và vẫn thử lại ở lượt sau', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response('khong phai wav')))
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
    expect(await synthesizeX('chào', 'vi', 'female')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('hết giờ thì dừng, không thử tiếp máy khác', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort())
    expect(await hear()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
