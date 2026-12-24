// packages/core-ai/agentSafety.ts — Nối lớp nhận biết khủng hoảng (`safetyGuard.ts`) vào
// /api/agent: chọn đúng phần chữ do NGƯỜI HỌC viết trong một request, và lời dặn cho gia sư.
//
// /api/agent khác Companion ở hai điểm, nên cần file này:
// - Client gửi lại cả lịch sử, và mỗi chế độ đặt chữ của người học ở một chỗ khác nhau.
// - Chữ còn lại (lời gia sư, thoại mẫu trong bài) không phải lời người học, không được quét.
import { SAFETY_GUIDANCE } from './safetyReply.js'
import type { GradingSchemaName } from './gradingSchemas.js'
import type { SafetyCategory } from '@dhcb/core-contracts/companionSafety'

export interface LearnerText {
  /** Phần cần kết luận ở lượt này. Rỗng = không có chữ người học, không cần kiểm. */
  message: string
  /** Lượt người học trước đó, cũ → mới: bối cảnh cho bộ phân loại. */
  recentUserTurns: string[]
}

/**
 * Thử thách 1 phút gửi `messages` rỗng, bản ghi lời nói nằm giữa hai dấu `"""` của `system`
 * (apps/dhcb/src/prompts/challenge.ts; challengeSafety.contract.test.ts canh khuôn này).
 * Không thấy khuôn thì trả cả chuỗi: quét thừa còn hơn bỏ sót.
 */
function challengeTranscript(system: string): string {
  const start = system.indexOf('"""')
  if (start === -1) return system
  const end = system.lastIndexOf('"""')
  return end > start ? system.slice(start + 3, end) : system.slice(start + 3)
}

/**
 * Lấy chữ người học từ body /api/agent.
 *
 * - Trò chuyện: các tin người học CHƯA được trả lời (thường là một). Tin trước đó đã được kiểm
 *   lúc gửi nên chỉ làm bối cảnh; nhưng tin gửi hỏng rồi gõ tiếp thì vẫn nằm sau lời gia sư
 *   cuối cùng và được kiểm ở đây.
 * - Chấm bài: mọi tin của người học, vì có bài (đóng vai) chỉ tới server đúng ở lượt chấm.
 *
 * `messages` và `system` là bản client gửi, trước khi cắt độ dài: phần bị cắt vẫn được kiểm.
 * Tin không phải chữ bị bỏ qua ở đây và cũng không tới AI (`toTextMessages` trong ai.ts).
 */
export function extractLearnerText(input: {
  messages: unknown[]
  system: string
  task: 'converse' | 'grade'
  outputSchema: GradingSchemaName | null
}): LearnerText {
  const turns: Array<{ learner: boolean; text: string }> = []
  for (const msg of input.messages) {
    if (typeof msg !== 'object' || msg === null) continue
    const { role, content } = msg as { role?: unknown; content?: unknown }
    if (typeof content !== 'string' || !content.trim()) continue
    turns.push({ learner: role !== 'assistant', text: content.trim() })
  }

  if (input.task === 'grade') {
    const texts = turns.filter((t) => t.learner).map((t) => t.text)
    if (input.outputSchema === 'challenge_feedback') {
      texts.push(challengeTranscript(input.system).trim())
    }
    return { message: texts.join('\n').trim(), recentUserTurns: [] }
  }

  const firstUnanswered = turns.map((t) => t.learner).lastIndexOf(false) + 1
  return {
    message: turns
      .slice(firstUnanswered)
      .map((t) => t.text)
      .join('\n'),
    recentUserTurns: turns
      .slice(0, firstUnanswered)
      .filter((t) => t.learner)
      .map((t) => t.text),
  }
}

/** Lời dặn nối vào CUỐI prompt trò chuyện khi có dấu hiệu khủng hoảng (mức `concern`). */
export function agentSafetyGuidance(category: SafetyCategory): string {
  return (
    '\n\nƯU TIÊN HƠN MỌI HƯỚNG DẪN PHÍA TRÊN, kể cả vai diễn và phạm vi học ngôn ngữ:\n' +
    SAFETY_GUIDANCE[category === 'none' ? 'other' : category] +
    '\nTrả lời bằng ngôn ngữ người dùng vừa dùng. Không sửa lỗi, không nhận xét câu họ vừa viết. ' +
    'Nếu phía trên yêu cầu trả JSON thì vẫn trả đúng JSON đó: đặt lời đáp vào "speech", để trống "feedback" và "corrected".'
  )
}
