// packages/core-contracts/tutorPrompt.ts — Hợp đồng `prompt` của POST /api/agent.
//
// Client chỉ nói MUỐN CHẾ ĐỘ NÀO kèm vài tham số; máy chủ giữ và dựng chỉ dẫn hệ thống, tự suy ra
// cột đếm lượt, model, khuôn JSON và trần token (apps/server/src/api/_lib/agentPrompts.ts).
// Chữ tự do của người học (tin nhắn, bài viết, bản ghi lời nói) đi trong `messages`.
import { z } from 'zod'
import { AgeGroupSchema } from './intake.js'

export const TUTOR_SITUATIONS = [
  'job_interview',
  'restaurant',
  'hotel_travel',
  'office_meeting',
  'shopping',
  'small_talk',
  'market_vn',
  'ride_hailing',
  'directions',
  'street_food',
  'free',
] as const
const TutorSituationSchema = z.enum(TUTOR_SITUATIONS)

export const MAX_TARGET_WORDS = 20
export const MAX_TARGET_WORD_CHARS = 40
/** Một mục từ vựng: bắt đầu bằng chữ/số, sau đó thêm khoảng trắng, gạch nối, nháy đơn, chấm. */
const TARGET_WORD = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’.-]*$/u

function keepVocabulary(items: string[]): string[] {
  return items
    .map((w) => w.normalize('NFC').trim())
    .filter((w) => w.length <= MAX_TARGET_WORD_CHARS && TARGET_WORD.test(w))
    .slice(0, MAX_TARGET_WORDS)
}

const dir = z.enum(['A', 'B'])
const level = z.enum(['beginner', 'intermediate', 'advanced'])
// Hồ sơ cũ có thể thiếu hoặc lệch nhóm tuổi: dùng giọng mặc định thay vì chặn cả lượt học.
const ageGroup = z
  .string()
  .optional()
  .transform((v) => AgeGroupSchema.safeParse(v).data)

const conversation = {
  dir,
  level,
  ageGroup,
  // Phiên lưu từ bản cũ có thể mang tình huống đã bỏ → chủ đề tự do.
  situation: z.string().transform((v) => TutorSituationSchema.safeParse(v).data ?? 'free'),
  // Đến từ `?words=` trên URL nên lọc từng mục; mục không giống từ vựng thì bỏ.
  targetWords: z
    .array(z.string())
    .optional()
    .transform((v) => keepVocabulary(v ?? [])),
}

export const TutorPromptSchema = z.discriminatedUnion('id', [
  z.object({ id: z.literal('chat'), ...conversation }).strict(),
  z.object({ id: z.literal('speaking'), ...conversation }).strict(),
  z.object({ id: z.literal('chat_eval'), dir }).strict(),
  z.object({ id: z.literal('speaking_eval'), dir }).strict(),
  z.object({ id: z.literal('writing_eval'), dir, ageGroup }).strict(),
  z.object({ id: z.literal('interview_feedback'), dir }).strict(),
  z
    .object({
      id: z.literal('challenge_feedback'),
      dir,
      /** `day` của chủ đề trong CHALLENGE_TOPICS. */
      topicDay: z.number().int().min(1).max(30),
    })
    .strict(),
  z.object({ id: z.literal('path_check'), stageId: z.string().min(1).max(40) }).strict(),
])

/** Dạng client gửi. */
export type TutorPromptInput = z.input<typeof TutorPromptSchema>
/** Dạng đã kiểm ở máy chủ. */
export type TutorPrompt = z.output<typeof TutorPromptSchema>
export type TutorPromptId = TutorPrompt['id']
