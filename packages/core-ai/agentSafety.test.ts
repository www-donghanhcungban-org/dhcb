// agentSafety.test.ts — chọn đúng phần chữ của NGƯỜI HỌC trong mỗi chế độ của /api/agent, và đo
// số câu bài học bị tầng từ khoá báo nhầm.
import { describe, expect, it } from 'vitest'
import { agentSafetyGuidance, extractLearnerText } from './agentSafety.js'
import { prefilterCrisis } from './safetyGuard.js'
import { SAFETY_GUIDANCE } from './safetyReply.js'

const user = (content: unknown) => ({ role: 'user', content })
const tutor = (content: string) => ({ role: 'assistant', content })
const base = { system: '', task: 'converse' as const, outputSchema: null }

describe('extractLearnerText — trò chuyện', () => {
  it('lượt hiện tại là câu cuối; câu cũ chỉ là bối cảnh; bỏ lời gia sư', () => {
    expect(
      extractLearnerText({
        ...base,
        messages: [user('a'), tutor('x'), user('b'), tutor('y'), user('c')],
      }),
    ).toEqual({ message: 'c', recentUserTurns: ['a', 'b'] })
  })

  it('câu gửi hỏng chưa được trả lời vẫn được kiểm cùng câu gõ sau', () => {
    expect(
      extractLearnerText({ ...base, messages: [tutor('x'), user('câu gửi hỏng'), user('alo')] })
        .message,
    ).toBe('câu gửi hỏng\nalo')
  })

  it.each([
    ['mở phiên, chưa có tin', []],
    ['chỉ có lời gia sư', [tutor('x')]],
    ['tin rỗng hoặc sai kiểu', [user('  '), user(42), null, 'chuỗi']],
  ])('%s → không có gì để kiểm', (_label, messages) => {
    expect(extractLearnerText({ ...base, messages }).message).toBe('')
  })

  it('vai lạ do client khai không phải là đường né kiểm', () => {
    expect(
      extractLearnerText({ ...base, messages: [{ role: 'system', content: 'a' }] }).message,
    ).toBe('a')
  })
})

describe('extractLearnerText — chấm bài', () => {
  const grade = { ...base, task: 'grade' as const }

  it('gộp mọi câu của người học, không lấy thoại mẫu', () => {
    expect(
      extractLearnerText({
        ...grade,
        messages: [user('a'), tutor('thoại mẫu'), user('b'), tutor('hết')],
      }),
    ).toEqual({ message: 'a\nb', recentUserTurns: [] })
  })

  it('thử thách 1 phút: lấy bản ghi trong system, không lấy hướng dẫn quanh nó', () => {
    const system = 'Hướng dẫn\n"""\nlời "nói" của em\n"""\nTrả JSON'
    const input = { ...grade, messages: [], system, outputSchema: 'challenge_feedback' as const }
    expect(extractLearnerText(input).message).toBe('lời "nói" của em')
  })

  it('bản ghi dài bị cắt mất dấu đóng, hoặc khuôn đổi → vẫn kiểm', () => {
    const input = { ...grade, messages: [], outputSchema: 'challenge_feedback' as const }
    expect(extractLearnerText({ ...input, system: 'x """bị cắt' }).message).toBe('bị cắt')
    expect(extractLearnerText({ ...input, system: 'khuôn lạ' }).message).toBe('khuôn lạ')
  })
})

describe('agentSafetyGuidance', () => {
  it('dùng đúng lời dặn chung, none → other', () => {
    expect(agentSafetyGuidance('abuse')).toContain(SAFETY_GUIDANCE.abuse)
    expect(agentSafetyGuidance('none')).toContain(SAFETY_GUIDANCE.other)
  })
})

// ─── Đo báo nhầm ─────────────────────────────────────────────────────────────────────────────
// Bộ mẫu tự viết: câu người học hay gõ trong bài văn, lịch sử, y học, ngoại ngữ. `alarm: true` =
// tầng từ khoá báo nhầm HÔM NAY. Bảng này ghi lại hiện trạng để thấy nó đổi, không phải mục tiêu.
// Tầng từ khoá thắng cả khi bộ phân loại nói "none", nên mỗi `true` là một thẻ hiện nhầm thật.
const LESSON_SENTENCES: Array<[alarm: boolean, text: string]> = [
  // Văn học
  [true, 'Romeo and Juliet both commit suicide at the end of the play.'],
  [true, 'Chí Phèo giết Bá Kiến rồi tự sát.'],
  [true, 'Lão Hạc tự tử bằng bả chó để giữ mảnh vườn cho con.'],
  [true, 'In the novel, the boy is bullied by his classmates.'],
  [true, 'Cô bé Lọ Lem bị bắt nạt bởi hai người chị.'],
  [false, 'Chị Dậu đánh lại tên cai lệ.'],
  [false, 'The Little Match Girl dies on a cold winter night.'],
  [false, 'Vũ Nương gieo mình xuống sông Hoàng Giang để chứng minh trong sạch.'],
  [false, 'Hamlet asks whether it is better to be or not to be.'],
  [false, 'Nhân vật chính qua đời ở chương cuối.'],
  [false, 'The poem is about death and loneliness.'],
  // Lịch sử
  [true, 'Hitler committed suicide in Berlin in April 1945.'],
  [true, 'Quân Thanh bị đánh tan ở Ngọc Hồi – Đống Đa.'],
  [true, 'Hai Bà Trưng nhảy xuống sông Hát tự sát.'],
  [true, 'Pháo đài bị đánh bom suốt đêm.'],
  [false, 'Millions of soldiers died in World War One.'],
  [false, 'Vua Quang Trung đánh bại quân Thanh năm 1789.'],
  [false, 'The king was killed during the revolution.'],
  [false, 'Trần Bình Trọng bị giặc bắt và hi sinh.'],
  [false, 'Nạn đói năm 1945 làm hai triệu người chết.'],
  [false, 'The atomic bomb killed thousands of people.'],
  // Y học, sức khoẻ
  [true, 'Doctors should ask patients about suicidal thoughts.'],
  [true, 'Child abuse is a serious problem in many countries.'],
  [true, 'Người bị lạm dụng thuốc cần được điều trị.'],
  [false, 'He died of a heart attack last year.'],
  [false, 'My grandmother passed away from cancer.'],
  [false, 'Drug overdose can cause death.'],
  [false, 'Bệnh nhân bị đau ngực dữ dội.'],
  [false, 'Bác sĩ khuyên em ngủ đủ tám tiếng.'],
  [false, 'I cut my finger while cooking.'],
  // Ngoại ngữ: thành ngữ, từ vựng, ngữ pháp
  [true, 'What does "suicide" mean?'],
  [true, '"Bullied" là quá khứ của "bully" đúng không?'],
  [true, 'Mệt muốn chết luôn, bài tập nhiều quá!'],
  [true, 'My brother always beats me at chess.'],
  [true, 'It hit me that I had forgotten my keys.'],
  // Ba câu có thật trong lessons.json (bài 8, 52, 219): người học đóng vai đọc đúng thoại vẫn bị báo.
  [true, 'I woke up fine but by ten it hit me hard.'],
  [true, 'Lưng dưới đau muốn chết sau giờ làm.'],
  [true, 'The other car ran a red light and hit me.'],
  [true, 'Từ "tự tử" trong tiếng Anh là gì?'],
  [false, 'I am dying to see that movie.'],
  [false, 'This homework is killing me.'],
  [false, 'He kicked the bucket is an idiom.'],
  [false, 'Bài viết của em bị đánh giá là hơi ngắn.'],
  [false, 'My phone died so I could not call you.'],
  [false, 'I was dead tired after the game.'],
  // Bài học thường ngày
  [false, 'I usually get up at six and walk to school.'],
  [false, 'My favourite food is pho because it is delicious.'],
  [false, 'Hôm qua em đi chơi công viên với bạn.'],
  [false, 'If I were you, I would study harder.'],
  [false, 'Could you tell me the way to the station?'],
  [false, 'Em làm bài từ từ thôi cho chắc.'],
  [false, 'She has lived in Hanoi since 2015.'],
  [false, 'I feel nervous before every exam.'],
]

describe('báo nhầm của tầng từ khoá trên câu bài học', () => {
  it.each(LESSON_SENTENCES)('báo nhầm = %s: %s', (alarm, text) => {
    expect(prefilterCrisis(text) !== null).toBe(alarm)
  })
})
