// packages/core-ai/learnerSafety.ts — Chỗ nối chung giữa lớp nhận biết khủng hoảng (`safetyGuard.ts`)
// và các endpoint gọi AI với chữ người dùng gõ. Endpoint mới chỉ cần ba bước:
//   1. trước khi gọi AI: `assessLearnerSafety` → mức `imminent` thì trả `IMMINENT_SAFETY_TEXT`,
//      hoàn lượt, không gọi AI sinh lời;
//   2. mọi phản hồi sau đó: `withSafetyNotice`;
//   3. bị từ chối trước bước 1 (hết lượt…): `withKeywordSafety`, không gọi mô hình nào.
import { withConcurrencyLimit } from '@dhcb/core-db/concurrencyLimiter'
import { buildSafetyNotice, type CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { assessSafety, keywordSafetyNotice } from './safetyGuard.js'
import { IMMINENT_SAFETY_REPLY } from './safetyReply.js'
import type { LearnerText } from './agentSafety.js'

/** Câu cố định mức nguy cấp cho màn hiện chữ thường (không dựng markdown). */
export const IMMINENT_SAFETY_TEXT = IMMINENT_SAFETY_REPLY.replaceAll('**', '')

/**
 * Kết luận cho chữ người học trong một yêu cầu: thẻ số hỗ trợ, hoặc `null` khi không có dấu hiệu.
 * Bộ phân loại hỏng hay thiếu khoá thì còn tầng từ khoá. Bộ phân loại cũng gọi Claude nên dùng chung
 * trần đồng thời với lời gọi sinh lời.
 */
export async function assessLearnerSafety(
  learner: LearnerText,
): Promise<CompanionSafetyNotice | null> {
  if (!learner.message.trim()) return null
  const anthropicApiKey = process.env.ANTHROPIC_API_KEY
  const { level, category } = anthropicApiKey
    ? await withConcurrencyLimit('anthropic', () => assessSafety({ ...learner, anthropicApiKey }))
    : await assessSafety(learner)
  return level === 'none' ? null : buildSafetyNotice(level, category)
}

/** Kèm thẻ vào thân phản hồi khi có kết luận. */
export function withSafetyNotice<T extends object>(
  body: T,
  notice: CompanionSafetyNotice | null,
): T & { safety?: CompanionSafetyNotice } {
  return notice ? { ...body, safety: notice } : body
}

/** Như trên, cho yêu cầu bị từ chối khi chưa có mô hình nào đọc câu này: chỉ chạy tầng từ khoá. */
export const withKeywordSafety = <T extends object>(body: T, text: string) =>
  withSafetyNotice(body, keywordSafetyNotice(text))
