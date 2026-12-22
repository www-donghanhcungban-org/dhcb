import { SESSION_MARKER_KEY } from '@core/authHeader'
import { loadStory } from '../data/stories/loader'
import { bufferToBlobUrl, ensureAudioWithTimeline, isLessonAudioBusy } from './tts'
import { getSharedAudio } from './sharedAudio'
import { GEMINI_VOICE_IDS, STUDIO_VOICE_IDS, type VoiceId } from './voiceTiers'

export const pagesOrigin = 'https://www-donghanhcungban-org.github.io'
type Books = ReadonlyMap<string, number>
type Play = {
  type: 'play'
  request: number
  book: string
  index: number
  voice: VoiceId
  lang: 'vi-VN' | 'en-US'
}
function record(value: unknown, size: number): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === size
  )
}
export function acceptHello(
  event: Pick<MessageEvent, 'origin' | 'source' | 'data'>,
  child: Window,
) {
  const data: unknown = event.data
  return (
    event.origin === pagesOrigin &&
    event.source === child &&
    record(data, 2) &&
    data.type === 'xgame:hello' &&
    data.v === 1
  )
}
export function validPlay(data: unknown, books: Books, voices: VoiceId[]): data is Play {
  if (!record(data, 6) || data.type !== 'play' || typeof data.book !== 'string') return false
  const voice = voices.find((v) => v === data.voice)
  return (
    !!voice &&
    typeof data.request === 'number' &&
    Number.isSafeInteger(data.request) &&
    data.request > 0 &&
    typeof data.index === 'number' &&
    Number.isInteger(data.index) &&
    data.index >= 0 &&
    data.index < (books.get(data.book) ?? 0) &&
    (data.lang === 'en-US' || (data.lang === 'vi-VN' && !STUDIO_VOICE_IDS.includes(voice)))
  )
}

type Reply =
  | { type: 'playing'; request: number; voice: VoiceId }
  | { type: 'ended'; request: number }
  | { type: 'error'; request: number; reason?: 'busy' }
export function startReader(books: Books, allowed: () => VoiceId[], send: (reply: Reply) => void) {
  let generation = 0
  let loading = false
  let release: (() => void) | undefined
  function stop() {
    generation++
    release?.()
    release = undefined
  }
  async function receive(data: unknown) {
    if (record(data, 1) && data.type === 'stop') return stop()
    if (!validPlay(data, books, allowed())) {
      if (
        record(data, 6) &&
        data.type === 'play' &&
        typeof data.request === 'number' &&
        Number.isSafeInteger(data.request)
      )
        send({ type: 'error', request: data.request })
      return
    }
    const { request, book, index, lang, voice } = data
    if (loading) return send({ type: 'error', reason: 'busy', request })
    stop()
    const ticket = generation
    function finish(type: 'ended' | 'error') {
      if (ticket !== generation) return
      stop()
      send({ type, request })
    }
    loading = true
    try {
      const story = await loadStory(book)
      if (ticket !== generation) return
      const text = story?.lines[index]?.[lang === 'en-US' ? 'en' : 'vi']
      if (story?.id !== book || !text?.trim() || !allowed().includes(voice) || isLessonAudioBusy())
        return finish('error')
      const result = await ensureAudioWithTimeline(text, lang, voice)
      if (ticket !== generation) return
      if (!allowed().includes(result.voice) || isLessonAudioBusy()) return finish('error')
      const audio = getSharedAudio()
      const url = bufferToBlobUrl(
        result.buffer,
        GEMINI_VOICE_IDS.includes(result.voice) ? 'audio/wav' : 'audio/mpeg',
      )
      const ended = () => finish('ended')
      const failed = () => finish('error')
      release = () => {
        audio.removeEventListener('ended', ended)
        audio.removeEventListener('error', failed)
        if (audio.src === url) {
          audio.pause()
          audio.removeAttribute('src')
          audio.load()
        }
        URL.revokeObjectURL(url)
      }
      audio.addEventListener('ended', ended)
      audio.addEventListener('error', failed)
      audio.src = url
      audio.playbackRate = 1
      await audio.play()
      if (ticket === generation) send({ type: 'playing', request, voice: result.voice })
    } catch {
      finish('error')
    } finally {
      loading = false
    }
  }
  return { stop, receive }
}

// Keep one reader across reloads. A replaced port cannot queue work in the new session.
export function connectGame(
  child: Window,
  books: Books,
  allowed: () => VoiceId[],
  status: (state: 'connected' | 'closed' | 'timeout') => void,
) {
  let port: MessagePort | undefined
  let closed = false
  const reader = startReader(
    books,
    () => (child.closed ? [] : allowed()),
    (reply) => port?.postMessage(reply),
  )
  function reset() {
    reader.stop()
    if (port) {
      port.onmessage = null
      port.postMessage({ type: 'closed' })
      port.close()
      port = undefined
    }
  }
  function close(reason: 'closed' | 'timeout' = 'closed') {
    if (closed) return
    closed = true
    reset()
    window.removeEventListener('message', hello)
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('storage', sessionChanged)
    clearInterval(poll)
    clearTimeout(timeout)
    status(reason)
  }
  function leave() {
    close()
  }
  function sessionChanged(event: StorageEvent) {
    if (event.key === null || event.key === SESSION_MARKER_KEY) close()
  }
  function hello(event: MessageEvent) {
    if (!acceptHello(event, child) || child.closed) return
    reset()
    const channel = new MessageChannel()
    port = channel.port1
    let lastRequest = 0
    port.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (child.closed || (record(data, 1) && data.type === 'disconnect')) return close()
      if (validPlay(data, books, allowed())) {
        if (data.request <= lastRequest) return
        lastRequest = data.request
      }
      void reader.receive(data)
    }
    child.postMessage({ type: 'ready', v: 1, voices: allowed() }, pagesOrigin, [channel.port2])
    clearTimeout(timeout)
    status('connected')
  }
  const poll = setInterval(() => {
    if (child.closed) close()
  }, 1000)
  const timeout = setTimeout(() => close('timeout'), 20000)
  window.addEventListener('message', hello)
  window.addEventListener('pagehide', leave)
  window.addEventListener('storage', sessionChanged)
  return leave
}
