import { describe, expect, it } from 'vitest'
import { clampVoiceToPlan, VOICE_TIERS } from './voiceAccess.js'
import { DEFAULT_SEED_VOICE_IDS, STUDIO_VOICE_IDS } from './googleTts.js'
import { ELEVEN_VOICE_IDS, elevenVoiceGender } from './elevenLabsTts.js'
import { GEMINI_VOICE_IDS } from './geminiTts.js'

describe('clampVoiceToPlan', () => {
  it('tài khoản không VIP được 8 giọng seed sẵn và 6 giọng đọc truyện', async () => {
    for (const voice of [...DEFAULT_SEED_VOICE_IDS, ...GEMINI_VOICE_IDS]) {
      expect(await clampVoiceToPlan(voice, 'free')).toBe(voice)
    }
  })

  // Bất biến CHI PHÍ: nền tảng miễn phí nhưng giọng tính tiền theo ký tự không mở cho mọi người.
  it('không mở giọng Studio và ElevenLabs cho tài khoản không VIP', async () => {
    for (const voice of ELEVEN_VOICE_IDS) {
      const fallback = elevenVoiceGender(voice) === 'male' ? 'Puck' : 'Kore'
      expect(await clampVoiceToPlan(voice, 'free')).toBe(fallback)
    }
    expect(await clampVoiceToPlan('Studio-O', 'free')).toBe('Kore')
    expect(await clampVoiceToPlan('Studio-Q', 'free')).toBe('Puck')
    for (const voice of [...ELEVEN_VOICE_IDS, ...STUDIO_VOICE_IDS]) {
      expect(VOICE_TIERS.free).not.toContain(voice)
    }
  })

  it('giọng ngoài quyền hạ về giọng mặc định cùng giới tính', async () => {
    expect(await clampVoiceToPlan('Autonoe', 'free')).toBe('Kore')
    expect(await clampVoiceToPlan('Umbriel', 'free')).toBe('Puck')
  })

  it('không ai gọi được giọng Studio hay ElevenLabs', async () => {
    for (const voice of [...ELEVEN_VOICE_IDS, ...STUDIO_VOICE_IDS]) {
      for (const plan of ['free', 'vip'] as const) {
        expect(await clampVoiceToPlan(voice, plan)).not.toBe(voice)
      }
    }
  })
})
