import { expect, it, vi } from 'vitest'
import { acceptHello, validPlay, startReader } from './xgameVoice'
import { VOICE_TIERS } from './voiceTiers'
import { loadStory } from '../data/stories/loader'
import { ensureAudioWithTimeline } from './tts'

vi.mock('../data/stories/loader', () => ({ loadStory: vi.fn() }))
vi.mock('./tts', () => ({ ensureAudioWithTimeline: vi.fn(), isLessonAudioBusy: () => false }))
const books = new Map([['fox', 2]])
const play = { type: 'play', request: 1, book: 'fox', index: 0, lang: 'en-US', voice: 'Kore' }
it('binds version and exact hello to the launched window and Pages', () => {
  const child = {} as Window
  const event = {
    origin: 'https://www-donghanhcungban-org.github.io',
    source: child,
    data: { type: 'xgame:hello', v: 1 },
  }
  expect(acceptHello(event, child)).toBe(true)
  expect(acceptHello({ ...event, origin: event.origin + '.invalid' }, child)).toBe(false)
  expect(acceptHello(event, {} as Window)).toBe(false)
  expect(acceptHello({ ...event, data: { ...event.data, text: 'x' } }, child)).toBe(false)
})
it('checks the whole catalog, plan and Studio language', () => {
  expect(VOICE_TIERS.vip).toHaveLength(28)
  for (const voice of VOICE_TIERS.vip) {
    expect(validPlay({ ...play, voice }, books, VOICE_TIERS.free)).toBe(
      VOICE_TIERS.free.includes(voice),
    )
    expect(validPlay({ ...play, voice }, books, VOICE_TIERS.vip)).toBe(true)
    expect(validPlay({ ...play, voice, lang: 'vi-VN' }, books, VOICE_TIERS.vip)).toBe(
      !voice.startsWith('Studio-'),
    )
  }
})
it('rejects malformed commands before loading and ignores cancelled results', async () => {
  const send = vi.fn()
  const reader = startReader(books, () => VOICE_TIERS.free, send)
  for (const bad of [
    null,
    [],
    { text: 'x' },
    { book: '../x' },
    { lang: 'vi' },
    { index: 2 },
    { index: -1 },
    { index: 0.5 },
    { voice: 'Studio-Q' },
    { request: 0 },
    { request: '1' },
  ]) {
    await reader.receive(bad && !Array.isArray(bad) ? { ...play, ...bad } : bad)
  }
  expect(loadStory).not.toHaveBeenCalled()
  expect(ensureAudioWithTimeline).not.toHaveBeenCalled()
  vi.mocked(loadStory).mockResolvedValue({
    id: 'fox',
    lines: [{ en: 'Fox', vi: 'Cáo' }],
  } as Awaited<ReturnType<typeof loadStory>>)
  const first = reader.receive(play)
  void reader.receive({ ...play, request: 2 })
  expect(send).toHaveBeenCalledWith({ type: 'error', reason: 'busy', request: 2 })
  reader.stop()
  await first
  expect(ensureAudioWithTimeline).not.toHaveBeenCalled()
  await reader.receive({ ...play, request: 3 })
  expect(ensureAudioWithTimeline).toHaveBeenCalledWith('Fox', 'en-US', 'Kore')
  expect(send).toHaveBeenLastCalledWith({ type: 'error', request: 3 })
})
