// Chữ người dùng không được nằm trong chỉ dẫn hệ thống của Đấu trường tranh biện và Trợ lý nhìn màn
// hình: nó đi trong tin nhắn, bọc thẻ dữ liệu có mã ngẫu nhiên, có trần độ dài.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const generate = vi.hoisted(() => vi.fn())
vi.mock('./chatFallback.js', () => ({ generateChatText: generate }))
const fetchAi = vi.hoisted(() => vi.fn())
vi.mock('@dhcb/core-http/fetchTimeout', () => ({ fetchWithTimeout: fetchAi }))

import { DebateArenaService } from './debateArenaService.js'
import { analyzeAmbientScreenFrame } from './ambientVisionService.js'

const MARK = 'DAU-HIEU-NGUOI-DUNG'
const TAG = /<du_lieu_([0-9a-f]{8}) nguon="[a-z_]+">/

describe('Đấu trường tranh biện', () => {
  const session = (motion: string, contents: string[]) => {
    const s = DebateArenaService.createDebateSession('u', {
      topicId: 't',
      motion,
      category: 'education',
      userStance: 'support',
      difficulty: 'advanced_c1',
      maxRounds: 4,
    })
    s.turns = contents.map((content, i) => ({
      id: `t${i}`,
      speakerId: 'u',
      speakerName: 'Người học',
      speakerRole: 'user' as const,
      content,
      detectedFallacy: 'none' as const,
      advancedVocabulary: [],
      logicScore: 1,
      persuasionScore: 1,
      timestamp: '',
    }))
    return s
  }
  const prompt = async (s: ReturnType<typeof session>) => {
    generate.mockReset().mockResolvedValue('ok')
    await DebateArenaService.generateAiTurn(s, 'negative')
    return generate.mock.calls[0]![0] as { system: string; userMessage: string }
  }

  it('kiến nghị và lời người học chỉ có trong tin nhắn, nằm trong thẻ dữ liệu', async () => {
    const p = await prompt(session(`${MARK}-1`, [`${MARK}-2`]))
    expect(p.system).not.toContain(MARK)
    const nonce = TAG.exec(p.userMessage)![1]!
    expect(p.system).toContain(`<du_lieu_${nonce}>`)
    for (const text of [`${MARK}-1`, `${MARK}-2`]) {
      const inside = p.userMessage.split(new RegExp(`<du_lieu_${nonce} [^>]*>|</du_lieu_${nonce}>`))
      expect(inside.some((part, i) => i % 2 === 1 && part.includes(text))).toBe(true)
    }
  })

  it('mã thẻ đổi theo từng lần gọi', async () => {
    const s = session('m', [])
    const nonce = async () => TAG.exec((await prompt(s)).userMessage)![1]
    expect(await nonce()).not.toBe(await nonce())
  })

  it('có trần độ dài, kể cả với phiên đã lưu trước đây', async () => {
    const p = await prompt(session('m'.repeat(9000), Array(6).fill('x'.repeat(9000))))
    expect(p.userMessage.length).toBeLessThan(300 + 6 * 2000 + 1500)
  })

  it('trình độ lạ trong phiên đã lưu không lọt vào chỉ dẫn hệ thống', async () => {
    const s = session('m', [])
    s.config.difficulty = MARK as never
    expect((await prompt(s)).system).not.toContain(MARK)
  })
})

describe('Trợ lý nhìn màn hình', () => {
  let savedKey: string | undefined
  beforeEach(() => {
    savedKey = process.env.GEMINI_API_KEY
    process.env.GEMINI_API_KEY = 'k'
    fetchAi.mockReset().mockImplementation(async () => new Response('{"candidates":[]}'))
  })
  afterEach(() => {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = savedKey
  })
  const sent = async (hint?: string) => {
    await analyzeAmbientScreenFrame('data:image/png;base64,AAAA', hint)
    return JSON.parse(fetchAi.mock.calls.at(-1)![1].body) as {
      systemInstruction: { parts: Array<{ text: string }> }
      contents: Array<{ role: string; parts: Array<{ text?: string; inlineData?: object }> }>
    }
  }

  it('lời dặn chỉ có trong tin nhắn, nằm trong thẻ dữ liệu; ảnh vẫn đi kèm', async () => {
    const body = await sent(MARK)
    const system = body.systemInstruction.parts[0]!.text
    expect(system).toContain('DUY NHẤT một JSON')
    expect(system).not.toContain(MARK)
    const [text, image] = body.contents[0]!.parts
    const nonce = TAG.exec(text!.text!)![1]
    expect(text!.text).toMatch(new RegExp(`>\\n${MARK}\\n</du_lieu_${nonce}>`))
    expect(system).toContain(`<du_lieu_${nonce}>`)
    expect(image!.inlineData).toEqual({ mimeType: 'image/png', data: 'AAAA' })
  })

  it('không có lời dặn: không có thẻ dữ liệu', async () => {
    expect((await sent()).contents[0]!.parts[0]!.text).not.toContain('du_lieu_')
    expect((await sent('  ')).contents[0]!.parts[0]!.text).not.toContain('du_lieu_')
  })

  it('lời dặn có trần độ dài', async () => {
    expect((await sent('x'.repeat(9000))).contents[0]!.parts[0]!.text!.length).toBeLessThan(700)
  })
})
