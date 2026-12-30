import { describe, it, expect } from 'vitest'
import { scoreSpeech } from './tinyAsrEvaluation'
const row = {
  id: '1',
  speaker: 'a',
  language: 'vi',
  reference: 'Tôi đã trả tiền.',
  actual: 'tôi đã trả tiền',
  baseline: 'TÔI ĐÃ TRẢ TIỀN',
  split: 'evaluation',
}
describe('Đánh giá nhận dạng giọng nói', () => {
  it('giữ dấu, chuẩn hóa NFC, cộng lỗi theo số từ gốc và tính cả lượt rỗng', () => {
    expect(
      scoreSpeech([
        row,
        { ...row, id: '2', speaker: 'b', reference: 'đã', actual: 'đa', baseline: 'đã' },
        { ...row, id: '3', reference: 'xin chào', actual: '', baseline: 'xin chào' },
      ]),
    ).toMatchObject({
      vi: { words: 7, wordErrors: 3, charErrors: 8, empty: 1, wer: 3 / 7, baselineWer: 0 },
    })
  })
  it('tách tiếng, không biến khoảng trống thành câu đúng, không suy ra đối chứng', () => {
    expect(
      scoreSpeech([
        {
          ...row,
          language: 'en',
          reference: 'She go to school',
          actual: 'She goes to school',
          baseline: undefined,
        },
        { ...row, id: '2', reference: '', actual: 'nói', baseline: undefined },
      ]),
    ).toMatchObject({ en: { wordErrors: 1, baselineWer: null }, vi: { falseSpeech: 1, wer: null } })
  })
  it('không trộn tập theo người nói hoặc lặp id', () => {
    expect(() => scoreSpeech([row, { ...row, id: '2', split: 'development' }])).toThrow()
    expect(() => scoreSpeech([row, row])).toThrow()
    expect(() => scoreSpeech([{ ...row, speaker: ' ' }])).toThrow()
    expect(() =>
      scoreSpeech([row, { ...row, id: '2', speaker: ' a ', split: 'development' }]),
    ).toThrow()
    expect(() => scoreSpeech([row], 'development')).toThrow()
  })
  it('giữ phủ định và số, bỏ dấu nháy bao ngoài', () => {
    const en = { ...row, language: 'en', reference: 'I didn’t pay 15', baseline: "I didn't pay 15" }
    const rows = [
      { ...en, actual: "‘I didn't pay 15’" },
      { ...en, id: '2', speaker: 'b', actual: 'I pay 50' },
    ]
    const report = scoreSpeech(rows).en
    expect(report).toMatchObject({
      words: 8,
      wordErrors: 2,
      speakers: 2,
      baselineWer: 0,
      delta95: { seed: 1230, wer: [0, 50] },
    })
    expect(scoreSpeech(rows.reverse()).en).toEqual(report)
  })
  it('không suy ra khoảng tin cậy từ một người hoặc đối chứng thiếu', () => {
    expect(scoreSpeech([row]).vi.delta95).toBeNull()
    const second = { ...row, id: '2', speaker: 'b', baseline: undefined }
    expect(scoreSpeech([row, second]).vi).toMatchObject({
      baselineWer: null,
      baselineCer: null,
      delta95: null,
    })
  })
  it('đếm im lặng riêng, không đưa vào mẫu số CER', () => {
    expect(scoreSpeech([{ ...row, reference: '', actual: "''" }]).vi).toMatchObject({
      silence: 1,
      falseSpeech: 0,
      wer: null,
      cer: null,
    })
  })
})
