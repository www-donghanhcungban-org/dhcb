// Chỉ gửi nhãn hoạt động cố định; không gửi URL, bài đang mở, điểm hay đáp án của app.
const english = new Map([
  ['tro-truyen', ['Hội thoại', 'Gợi ý một cách mở đầu cuộc hội thoại.']],
  ['luyen-noi', ['Luyện nói', 'Gợi ý cách luyện nói một câu cho tự nhiên.']],
  ['luyen-nghe', ['Luyện nghe', 'Gợi ý cách bắt từ khóa khi nghe.']],
  ['luyen-viet', ['Luyện viết', 'Gợi ý cách tự kiểm tra một câu mình vừa viết.']],
  ['bai-hoc', ['Bài học tiếng Anh', 'Gợi ý một cách tự kiểm tra mình đã hiểu bài.']],
  ['truyen', ['Đọc truyện', 'Gợi ý cách đoán nghĩa của từ khi đọc.']],
  ['tu-dien', ['Từ vựng', 'Gợi ý cách nhớ và dùng một từ mới.']],
  ['cau-thong-dung', ['Mẫu câu', 'Gợi ý cách luyện một mẫu câu trong tình huống khác.']],
  ['so-tay-loi-sai', ['Ôn lỗi sai', 'Gợi ý cách ôn một lỗi mà mình hay gặp.']],
] as const)
const review = ['Ôn tập', 'Gợi ý cách tự ôn lại một kiến thức.'] as const
const stem = ['Bài học STEM', 'Gợi ý bước đầu để mình tự giải, không nêu đáp án.'] as const
const programming = ['Lập trình', 'Gợi ý cách chia bài tập thành các bước nhỏ.'] as const
export type LearningActivity = readonly [label: string, starter: string]

export function learningActivity(path: string): LearningActivity | undefined {
  const parts = path.split('/').filter(Boolean)
  if (parts.some((p) => ['on-thi', 'chan-doan', 'placement', 'thu-thach'].includes(p))) return
  if (parts[0] === 'luyen-tap' && parts.length === 1) return review
  if (parts[0] !== 'goc-hoc-tap') return
  const [, subject, tool] = parts
  if (subject === 'on-tap' || tool === 'on-tap') return review
  // Tuyến CEFR chỉ nhận opt-in từ màn đang học, không mở hộp chỉ vì URL khớp.
  if (subject === 'english') return english.get(tool as Parameters<typeof english.get>[0])
  if (subject === 'programming') {
    if (tool && ['bai-hoc', 'chay-thu', 'du-an', 'khoa-hoc', 'bac', 'huong'].includes(tool))
      return programming
    return
  }
  if (tool === 'bai-hoc') return stem
}

export function learningHintMessage(activity: LearningActivity, question: string) {
  return {
    message: `Hoạt động: ${activity[0]}.\nCâu hỏi của người học: ${question.trim().slice(0, 1200)}`,
    intent: 'learning_hint',
    domain: 'learning',
    ephemeral: true,
    liveVoice: true,
    tokenBudget: 700,
  }
}
