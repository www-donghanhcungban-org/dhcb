import { expect, it } from 'vitest'
import { checkPcm, checkReply, insertSpeech, SpeechOverflow } from './contract'
it('thay vùng chọn, giữ nguyên Unicode và con trỏ', () => {
  expect(insertSpeech('Hẹn thứ hai lúc 9 giờ', 4, 11, 'thứ ba', 100, true)).toEqual({
    text: 'Hẹn thứ ba lúc 9 giờ',
    caret: 10,
  })
  expect(insertSpeech('🌱', 2, 2, 'đã\nxong', 12, true)).toEqual({ text: '🌱đã xong', caret: 9 })
  expect(insertSpeech('a', 1, 1, 'b\nc', 4, false).text).toBe('ab\nc')
})
it('không cắt giữa emoji, không ghi đè khi quá trần hoặc kết quả rỗng', () => {
  expect(() => insertSpeech('🌱', 1, 1, 'a', 9, true)).toThrow()
  expect(() => insertSpeech('a', 1, 1, 'năm', 3, true)).toThrow(new SpeechOverflow(1))
  expect(() => insertSpeech('cũ', 0, 2, '  ', 9, false)).toThrow()
})
it('giới hạn mẫu PCM 16k mono, 60 giây', () => {
  for (const n of [1, 959999, 960000]) expect(() => checkPcm(new Float32Array(n))).not.toThrow()
  for (const x of [
    new Float32Array(0),
    new Float32Array(960001),
    Float32Array.of(NaN),
    Float32Array.of(-1.1),
  ])
    expect(() => checkPcm(x)).toThrow()
})
it('không nhận kết quả cũ hoặc sai ngôn ngữ', () => {
  const reply = { kind: 'result', id: 4, lang: 'vi', text: 'đúng' }
  expect(checkReply(reply, 4, 'vi')).toBe('đúng')
  expect(() => checkReply(reply, 3, 'vi')).toThrow()
  expect(() => checkReply(reply, 4, 'en')).toThrow()
  expect(() => checkReply({ ...reply, text: 42 }, 4, 'vi')).toThrow()
})
