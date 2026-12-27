import { describe, expect, it } from 'vitest'
import { sttCostUsd, ttsCostUsd } from './speechCost.js'

describe('ước tính chi phí giọng nói (cho cảnh báo ngân sách)', () => {
  it('Chirp 3 HD và Gemini tính $30, WaveNet $4 cho 1 triệu ký tự', () => {
    expect(ttsCostUsd('chirp3-hd', 1_000_000)).toBe(30)
    expect(ttsCostUsd('gemini', 1_000_000)).toBe(30)
    expect(ttsCostUsd('wavenet', 1_000_000)).toBe(4)
  })

  it('nhận giọng: tính 30 giây mỗi lượt theo $0,04/giờ', () => {
    expect(sttCostUsd('groq', 'whisper-large-v3-turbo')).toBeCloseTo(0.000333, 6)
  })

  it('không có ký tự → 0', () => {
    expect(ttsCostUsd('chirp3-hd', 0)).toBe(0)
  })
})
