import { describe, it, expect } from 'vitest'
import { shapeFrames, type SpeechShape } from '@dhcb/core-contracts/speechShapes'
import { makeMotion, mouthAt } from './motion.mjs'
import { articulation } from './speechMotion'
import { syllableShapes, vietnameseCues } from './vietnameseCues'

describe('Tư thế môi theo tiếng Việt và tín hiệu', () => {
  it.each([
    ['em', ['EH', 'PP']],
    ['họp', ['OO', 'PP']],
    ['phím', ['FF', 'EE', 'PP']],
    ['bơ', ['PP', 'UH']],
    ['bư', ['PP', 'IH']],
    ['mũ', ['PP', 'UW']],
    ['già', ['AA']],
  ] as const)('%s giữ phụ âm và bỏ dấu thanh', (word, phones) => {
    expect(syllableShapes(word)).toEqual(phones)
    expect(syllableShapes(word.normalize('NFD'))).toEqual(phones)
  })
  it('đặt mốc theo hai vùng có tiếng, không gán bừa khi lệch số âm tiết', () => {
    const pcm = new Float32Array(16000)
    for (const center of [3800, 11500])
      for (let i = -1500; i <= 1500; i++)
        pcm[i + center] = 0.4 * Math.cos(i * 0.12) * Math.exp(-((i / 950) ** 2))
    const cues = vietnameseCues('Em họp.', pcm, 16000)
    expect(cues.map((f) => f.shape)).toEqual(['EH', 'PP', 'OO', 'PP'])
    expect(articulation(pcm, 16000, 0.5, cues).jawOpen).toBe(0)
    expect(vietnameseCues('em', pcm, 16000)).toEqual([])
    expect(vietnameseCues('123', pcm, 16000)).toEqual([])
    expect(vietnameseCues('Em họp.', pcm, 0)).toEqual([])
  })
  it('hỗ trợ 18 tư thế và luôn phát trọng số hợp lệ', () => {
    const names: SpeechShape[] = [
      'PP',
      'FF',
      'AA',
      'OO',
      'REST',
      'EE',
      'EH',
      'IH',
      'UH',
      'UW',
      'ER',
      'R',
      'L',
      'SS',
      'SH',
      'TH',
      'DD',
      'KK',
    ]
    const poses = names.map((shape) => mouthAt(shapeFrames([shape], 0, 200), 100))
    expect(new Set(poses.map((p) => JSON.stringify(p))).size).toBe(18)
    expect(
      poses.every((p) => Object.values(p).every((x) => Number.isFinite(x) && x >= 0 && x <= 1)),
    ).toBe(true)
    expect(poses[5]!.mouthStretch).toBeGreaterThan(0.8)
    expect(poses[9]!.mouthFunnel).toBeGreaterThan(0.9)
    expect(poses[15]!.tongueUp).toBeGreaterThan(0.85)
  })
  it('khép môi giữa hai nguyên âm dù khung hình lệch pha', () => {
    const cues = [
      ...shapeFrames(['AA'], 0, 300),
      ...shapeFrames(['PP'], 300, 340),
      ...shapeFrames(['AA'], 340, 700),
    ]
    for (const fps of [30, 60])
      for (let offset = 0; offset < 20; offset++) {
        const motion = makeMotion(() => 0.5)
        let closed = false
        for (let k = 0; k < fps * 0.5; k++) {
          const t = (k + offset / 20) / fps
          const { weights } = motion.tick(t, {
            emotion: 'speaking',
            talking: true,
            look: [0, 0],
            reduced: false,
            mouth: mouthAt(cues, t * 1000),
          })
          if (t >= 0.3 && t < 0.34 && weights.jawOpen! <= 0.1 && weights.mouthPress! >= 0.65)
            closed = true
          if (t > 0.45) expect(weights.jawOpen).toBeGreaterThan(0.8)
        }
        expect(closed).toBe(true)
      }
  })
  it('điểm nhấn làm thay đổi chân mày mà không đổi tư thế khẩu hình', () => {
    const tick = (onset: number) =>
      makeMotion(() => 0.2).tick(0.5, {
        emotion: 'speaking',
        look: [0, 0],
        talking: true,
        reduced: false,
        mouth: { jawOpen: 0.38, energy: 0.65, onset },
      }).weights
    expect(tick(0.8).browUp).toBeGreaterThan(tick(0).browUp!)
    expect(tick(0.8).jawOpen).toBe(tick(0).jawOpen)
  })
})
