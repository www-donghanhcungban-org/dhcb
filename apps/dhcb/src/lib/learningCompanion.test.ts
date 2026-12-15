import { describe, expect, it } from 'vitest'
import { learningActivity, learningHintMessage } from './learningCompanion'

describe('trợ giúp trong bài', () => {
  it.each([
    ['/goc-hoc-tap/english/tro-truyen', 'Hội thoại'],
    ['/goc-hoc-tap/english/luyen-noi', 'Luyện nói'],
    ['/goc-hoc-tap/english/luyen-nghe', 'Luyện nghe'],
    ['/goc-hoc-tap/english/luyen-viet', 'Luyện viết'],
    ['/goc-hoc-tap/english/truyen/chu-de-rieng', 'Đọc truyện'],
    ['/goc-hoc-tap/physics/bai-hoc/bai-rieng', 'Bài học STEM'],
    ['/goc-hoc-tap/programming/bai-hoc/bai-rieng', 'Lập trình'],
    ['/goc-hoc-tap/on-tap', 'Ôn tập'],
  ])('định tuyến %s bằng nhãn tĩnh', (path, label) => {
    const activity = learningActivity(path)
    expect(activity?.[0]).toBe(label)
    expect(learningHintMessage(activity!, '  Giải thích giúp mình.  ')).toEqual({
      message: `Hoạt động: ${label}.\nCâu hỏi của người học: Giải thích giúp mình.`,
      intent: 'learning_hint',
      domain: 'learning',
      ephemeral: true,
      liveVoice: true,
      tokenBudget: 700,
    })
  })
  it.each([
    '/',
    '/ban-dong-hanh',
    '/goc-hoc-tap/english/on-thi',
    '/goc-hoc-tap/english/lo-trinh/a1',
    '/placement',
    '/goc-hoc-tap/english/thu-thach',
    '/goc-hoc-tap/programming/lo-trinh/x/chan-doan',
    '/goc-hoc-tap/english/luyen-noi-cu',
  ])('không hiện lối trợ giúp tại %s', (path) => {
    expect(learningActivity(path)).toBeUndefined()
  })
})
