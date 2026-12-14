import { describe, expect, it } from 'vitest'
import { bindSpeechTrack, clearSpeechTrack, playingTrack } from '../../../lib/speechTrack'
import { makeMotion } from './motion.mjs'
import { estimateMouth, speechMouth } from './speechMotion'

function player() {
  return {
    src: 'blob:1',
    currentSrc: 'blob:1',
    currentTime: 0.1,
    readyState: 4,
    paused: false,
    ended: false,
    error: null,
  }
}

describe('Khẩu hình Bạn Đồng Hành', () => {
  it('theo đồng hồ phát, kể cả khi tua lại và khi thẻ audio đổi chủ', () => {
    const state = player()
    const audio = state as HTMLAudioElement
    const buffer = new ArrayBuffer(0)
    expect(speechMouth(audio)).toEqual({})
    bindSpeechTrack(
      audio,
      state.src,
      [
        { startMs: 0, endMs: 200, viseme: 'AA' },
        { startMs: 200, endMs: 400, viseme: 'PP' },
      ],
      buffer,
    )
    expect(speechMouth(audio).jawOpen).toBeGreaterThan(0.8)
    state.currentTime = 0.3
    expect(speechMouth(audio).mouthPress).toBeGreaterThan(0.8)
    state.currentTime = 0.1
    expect(speechMouth(audio).jawOpen).toBeGreaterThan(0.8)
    state.paused = true
    expect(speechMouth(audio)).toEqual({})
    state.paused = false
    state.src = 'blob:2'
    expect(playingTrack(audio)).toBeNull()
    bindSpeechTrack(audio, state.src, null, buffer)
    expect(playingTrack(audio)).toBeNull()
    state.currentSrc = state.src
    clearSpeechTrack(audio, 'blob:1')
    expect(playingTrack(audio)?.src).toBe('blob:2')
    clearSpeechTrack(audio)
    expect(playingTrack(audio)).toBeNull()
  })

  it('khớp theo tín hiệu khi thiếu mốc và nghỉ khi không có tiếng', () => {
    const samples = new Float32Array(16000)
    for (let i = 0; i < 8000; i++) samples[i] = Math.sin(i * 0.1) * 0.45
    expect(estimateMouth(samples, 16000, 0.25).jawOpen).toBeGreaterThan(0.4)
    expect(estimateMouth(samples, 16000, 0.75).jawOpen).toBe(0)
    expect(estimateMouth(samples, 16000, 2)).toEqual({})
  })

  it('chớp hai mắt, thay nét mặt và tôn trọng giảm chuyển động', () => {
    const motion = makeMotion(() => 0.5)
    const frame: Parameters<typeof motion.tick>[1] = {
      emotion: 'happy',
      mouth: {},
      look: [0, 0],
      reduced: false,
      talking: true,
    }
    const pose = motion.tick(1.33, frame).weights
    expect(pose.eyeBlinkLeft).toBe(1)
    expect(pose.eyeBlinkRight).toBe(1)
    expect(pose.mouthSmile).toBeGreaterThan(0.6)
    expect(motion.tick(1.34, { ...frame, reduced: true }).weights.eyeBlinkLeft).toBe(0)
    expect(motion.tick(1.7, { ...frame, emotion: 'focus' }).weights.browKnit).toBeGreaterThan(0.3)
  })
})
