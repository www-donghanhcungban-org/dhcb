// packages/core-contracts/learnerIntent.ts — HỢP ĐỒNG "Ý ĐỊNH HỌC" của người mới.
// Đặc tả: docs/specs/2026-09-15-learning-ux-s05-bat-dau-theo-y-dinh.md §③.1.
//
// Người mới nói trong ≤ 5 câu: học MÔN gì · để làm gì · mỗi ngày bao lâu · đã quen chưa · lớp mấy.
// Từ đó hệ thống chọn ĐÚNG MỘT việc để bắt đầu.
//
// LUẬT SỐ 1 CỦA SẢN PHẨM: đây là ĐẦU VÀO để chọn việc, KHÔNG BAO GIỜ là đầu ra hiển thị. Vì vậy
// hợp đồng này cố ý KHÔNG có trường điểm/bậc/xếp hạng, và `.strict()` (qua `versionedObject`)
// khiến mọi trường lạ — kể cả `score` ai đó "tiện tay" thêm về sau — bị Zod từ chối ngay.

import { z } from 'zod'
import { versionedObject } from './version.js'

export const LEARNER_INTENT_SCHEMA_VERSION = 1

/** Id môn — đúng tập `SUPPORTED_SUBJECTS[].id` của `@dhcb/core-learner/subjectRegistry`. */
export const IntentSubjectIdSchema = z.enum(['english', 'programming'])
export type IntentSubjectId = z.infer<typeof IntentSubjectIdSchema>

/** Câu 2 — "Bạn học để làm gì?" */
export const IntentPurposeSchema = z.enum(['thi_cu', 'cong_viec', 'so_thich', 'chua_ro'])
export type IntentPurpose = z.infer<typeof IntentPurposeSchema>

/** Câu 3 — phút mỗi ngày; trùng MINUTES của Onboarding (5/10/20/30) để S06 tái dùng. */
export const IntentTimeBudgetSchema = z.union([
  z.literal(5),
  z.literal(10),
  z.literal(20),
  z.literal(30),
])
export type IntentTimeBudget = z.infer<typeof IntentTimeBudgetSchema>

/**
 * Câu 4 — tự khai, CHỈ để chọn việc, KHÔNG BAO GIỜ hiển thị (§③.5 T6).
 * Token cố ý KHÔNG phải chữ tiếng Việt: nếu nó lọt lên giao diện, test rò rỉ bắt được ngay.
 */
export const IntentLevelSchema = z.enum(['lv_new', 'lv_some', 'lv_solid'])
export type IntentLevel = z.infer<typeof IntentLevelSchema>

/**
 * [2026-12-17] Bốn môn STEM đã gỡ nên không còn câu "lớp mấy" và trường `grade`. Cột `grade` ở
 * CSDL vẫn còn (migration đã phát hành, không drop) nhưng luôn ghi `NULL`.
 */
export const LearnerIntentSchema = versionedObject(
  {
    /** Giữ ĐÚNG thứ tự người dùng bấm: môn bấm trước là môn được chọn việc chính. */
    subjectIds: z
      .array(IntentSubjectIdSchema)
      .min(1)
      .max(IntentSubjectIdSchema.options.length)
      .refine((a) => new Set(a).size === a.length, 'Môn bị trùng'),
    purpose: IntentPurposeSchema.optional(),
    timeBudget: IntentTimeBudgetSchema.optional(),
    level: IntentLevelSchema.optional(),
    createdAt: z.number().int().positive(),
    updatedAt: z.number().int().positive(),
  },
  LEARNER_INTENT_SCHEMA_VERSION,
)
export type LearnerIntent = z.infer<typeof LearnerIntentSchema>

/**
 * Đọc ý định ĐÃ LƯU từ trước đợt gỡ bốn môn (CSDL, localStorage, bộ nhớ thiết bị khác).
 *
 * Dữ liệu cũ có thể chứa mã môn đã gỡ và trường `grade`; schema hiện hành là `.strict()` nên sẽ
 * từ chối cả bản. Hàm này giữ phần còn hợp lệ: bỏ mã môn không còn mở (giữ thứ tự và loại trùng),
 * bỏ `grade`. Hết môn thì trả `null` để người học chọn lại — không đoán môn thay họ.
 * GHI (PUT, `buildIntent`) vẫn dùng schema chặt: mã môn đã gỡ bị từ chối chứ không bị lọc ngầm.
 */
export function readStoredLearnerIntent(raw: unknown): LearnerIntent | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const { subjectIds, ...rest } = raw as Record<string, unknown>
  // `grade` (khối lớp của bốn môn đã gỡ) không còn trong schema nên phải bỏ đi, nếu không `.strict()` từ chối cả bản.
  delete rest.grade
  if (!Array.isArray(subjectIds)) return null
  const open = [
    ...new Set(
      subjectIds.filter((id): id is IntentSubjectId => IntentSubjectIdSchema.safeParse(id).success),
    ),
  ]
  if (open.length === 0) return null
  const parsed = LearnerIntentSchema.safeParse({ ...rest, subjectIds: open })
  return parsed.success ? parsed.data : null
}

// Bỏ hết 5 câu ⇒ KHÔNG có LearnerIntent (không lưu bản rỗng); gợi ý mặc định là `/goc-hoc-tap`.
