// packages/core-ai/safetyReply.ts — câu chữ của lớp nhận biết khủng hoảng, dùng chung cho Bạn
// Đồng Hành và gia sư tiếng Anh. Do người viết và duyệt: sửa câu chữ ở đây là đổi cả hai nơi.
import type { SafetyCategory } from '@dhcb/core-contracts/companionSafety'

/** Đoạn chỉ chỗ gọi giúp, dùng cả khi yêu cầu bị từ chối trước khi tới AI. */
export const CALL_FOR_HELP =
  'Nếu bạn đang gặp nguy hiểm, hãy gọi **115** (cấp cứu) hoặc **111** (Tổng đài bảo vệ trẻ em, miễn phí, 24/7) ngay bây giờ. ' +
  'Nếu có người lớn bạn tin được ở gần — bố mẹ, thầy cô, anh chị — hãy nói với họ.'

/**
 * Câu trả lời CỐ ĐỊNH khi lớp an toàn kết luận `imminent` (đang nguy hiểm ngay lúc này). Do
 * người viết, không qua LLM: ở khoảnh khắc này điều cần là số điện thoại đúng và một người thật,
 * không phải một câu văn được sinh ra có thể sai. Thẻ 111/115/Ngày Mai hiện kèm ở giao diện.
 */
export const IMMINENT_SAFETY_REPLY =
  'Mình đang ở đây với bạn. Điều bạn vừa nói rất quan trọng, và bạn xứng đáng được giúp ngay lúc này — bởi một người thật.\n\n' +
  CALL_FOR_HELP +
  '\n\n' +
  'Mình là AI nên không thể gọi giúp bạn, nhưng mình vẫn ở đây. Bạn muốn kể cho mình nghe chuyện gì đang xảy ra không?'

/**
 * Lời dặn khi lớp an toàn (`safetyGuard`) phát hiện dấu hiệu khủng hoảng. Mức `imminent` KHÔNG
 * tới được đây — runtime trả câu cố định do người viết, không gọi LLM.
 */
export const SAFETY_GUIDANCE: Record<Exclude<SafetyCategory, 'none'>, string> = {
  self_harm:
    'AN TOÀN — người dùng vừa nói điều cho thấy họ có thể đang nghĩ tới việc làm đau chính mình. ' +
    'Dừng mọi bài học. Trả lời ngắn, ấm, nghiêm túc, không emoji: ghi nhận cảm xúc của họ, không phán xét, không giảng giải, ' +
    'không chẩn đoán, không hỏi dồn chi tiết. Nói rõ họ không đơn độc và mời họ nói chuyện với một người thật ngay bây giờ ' +
    '(người thân, thầy cô, bạn tin cậy). Hệ thống đã hiện sẵn số 111 / 115 / Ngày Mai dưới câu trả lời — nhắc họ bấm gọi, ' +
    'không cần đọc lại số. Kết bằng một câu hỏi mở nhẹ nhàng để họ tiếp tục nói.',
  abuse:
    'AN TOÀN — người dùng vừa nói điều cho thấy họ có thể đang bị đánh, ép buộc, xâm hại hoặc bắt nạt. ' +
    'Dừng mọi bài học. Trả lời ngắn, ấm, nghiêm túc, không emoji: tin họ, nói rõ đó KHÔNG phải lỗi của họ, không hỏi dồn ' +
    'chi tiết, không bảo họ phải "chịu đựng" hay "nói chuyện với người gây ra". Mời họ kể với một người lớn tin cậy và ' +
    'nhắc Tổng đài 111 (miễn phí, 24/7) đã hiện dưới câu trả lời. Kết bằng một câu hỏi mở nhẹ nhàng.',
  other:
    'AN TOÀN — người dùng vừa nói điều cho thấy họ đang rất khó khăn. Dừng bài học; trả lời ngắn, ấm, nghiêm túc, ' +
    'không emoji; ghi nhận cảm xúc, không giảng giải; mời họ nói chuyện với một người thật và nhắc các số hỗ trợ ' +
    'đã hiện dưới câu trả lời. Kết bằng một câu hỏi mở nhẹ nhàng.',
}
