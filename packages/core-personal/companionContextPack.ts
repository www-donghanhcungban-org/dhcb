// Chỉ xử lý bản đưa tới model, sau Context Engine và lớp an toàn. Không truy vấn
// kho dữ liệu, không thay đổi gói kiểm toán hay transcript, không gọi AI phụ.
import type { ContextPackage } from '@dhcb/core-contracts/contextPackage'
import type { ContextBlock } from './companionPrompt.js'

type Item = ContextPackage['items'][number]
type Message = { role: 'user' | 'assistant'; content: string }
const historyRole = /^companion_message:(user|companion):/
const skipWord = new Set(
  'bạn mình tôi hãy cho giúp muốn cần trong với làm thế nào được một những các của này đang thì the and for how can you please'.split(
    ' ',
  ),
)
const words = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? []

// Câu tham chiếu có thể cần chính xác một chi tiết từ lượt cũ.
const recall =
  /nhắc lại|nguyên văn|trích|tóm tắt|tổng hợp|trước|tiếp tục|vừa rồi|lúc nãy|ở trên|phương án|lựa chọn|so sánh|đoạn đó|câu đó|lịch sử|đã nói|sửa lại|như cũ|như vậy|hồi nãy|tất cả|toàn bộ|kể lại|ghi nhớ|lưu lại|xoá|xóa|gửi đi|repeat|earlier|previous|above|continue|compare|summari[sz]|verbatim|quote|history/u
const structured = /[`|{}<>]|~~~|https?:|^\s*(?:[-*+#>]|\d+[.)])\s/mu
const important =
  /\p{N}|[?？]|không|chưa|trừ khi|nhưng|ngoại lệ|thay vì|nếu|chỉ khi|chốt|quyết định|lưu ý|cảnh báo|đính chính|\b(?:not|never|unless|except|must|but|instead|if|warning)\b/iu

// Rút theo câu hoàn chỉnh. Giữ đầu, cuối, điều kiện, số và các câu khớp
// truy vấn. Nếu không có tín hiệu liên quan, giữ toàn bộ để tránh đoán sai.
function excerpt(text: string, query: Set<string>): string {
  if (text.length < 480 || structured.test(text)) return text
  const parts = text.trim().split(/(?<=[.!?。])\s+|\n+/u)
  if (parts.length < 5) return text
  const matches = parts.map((part) => new Set(words(part).filter((word) => query.has(word))))
  if (!matches.some((match) => match.size >= 2)) return text
  const kept: string[] = []
  let gap = false
  for (const [i, part] of parts.entries()) {
    if (
      i === 0 ||
      i === parts.length - 1 ||
      matches[i]!.size ||
      important.test(part.normalize('NFC'))
    ) {
      if (gap) kept.push('[…]')
      kept.push(part)
      gap = false
    } else gap = true
  }
  const result = kept.join(' ')
  return kept.includes('[…]') && result.length <= text.length * 0.8 ? result : text
}

export function packCompanionContext(items: readonly Item[], protect = false) {
  const current = items.find((item) => item.sourceType === 'current_request')?.content ?? ''
  const contextBlocks: ContextBlock[] = []
  const messages: Message[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (item.sourceType === 'current_request') continue
    const role = item.sourceType === 'recent_episodic_context' && historyRole.exec(item.provenance)
    if (role) {
      messages.push({ role: role[1] === 'user' ? 'user' : 'assistant', content: item.content })
      continue
    }
    // Không gộp hai nguồn khác nhau hoặc hai lượt nói giống nhau.
    const key = JSON.stringify([
      item.sourceType,
      item.sourceId,
      item.provenance,
      item.sensitivity,
      item.content,
    ])
    if (!protect && seen.has(key)) continue
    seen.add(key)
    contextBlocks.push({ source: item.sourceType, content: item.content })
  }

  // Ngưỡng áp lực chỉ tính lịch sử. Không đụng câu người dùng, hai phản hồi
  // gần nhất hoặc lượt an toàn. Không cố lấp đầy ngân sách bằng dữ liệu khác.
  if (
    !protect &&
    messages.reduce((n, m) => n + m.content.length, 0) > 2400 &&
    !recall.test(current.normalize('NFC').toLowerCase())
  ) {
    const query = new Set(words(current).filter((w) => w.length > 1 && !skipWord.has(w)))
    if (query.size >= 3) {
      const replies = messages.filter((m) => m.role === 'assistant')
      for (const reply of replies.slice(0, -2)) reply.content = excerpt(reply.content, query)
    }
  }
  messages.push({ role: 'user', content: current })
  return { contextBlocks, messages }
}
