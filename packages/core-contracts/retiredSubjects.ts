// retiredSubjects.ts — bốn môn ĐÃ GỠ (2026-12-17): Toán, Vật lí, Hoá học, Sinh học.
//
// Mã, bài học và API của bốn môn đã xoá khỏi repo, nhưng dữ liệu cũ có thể còn ở thiết bị người
// dùng và CSDL (xử lý ở lát S4–S5 của `docs/specs/2026-12-17-go-bo-bon-mon.md`). File này là MỘT
// chỗ duy nhất biết "môn nào đã gỡ" để các lớp đọc dữ liệu cũ và chặn liên kết cũ dùng chung.

export const RETIRED_SUBJECT_IDS = ['mathematics', 'physics', 'chemistry', 'biology'] as const
export type RetiredSubjectId = (typeof RETIRED_SUBJECT_IDS)[number]

const RETIRED_SET: ReadonlySet<string> = new Set<string>(RETIRED_SUBJECT_IDS)

/** Mã môn này có phải một trong bốn môn đã gỡ không (so khớp chính xác, phân biệt hoa thường). */
export function isRetiredSubjectId(id: string | undefined): id is RetiredSubjectId {
  return id !== undefined && RETIRED_SET.has(id)
}

/**
 * Khoá thẻ ôn của bốn môn đã gỡ: `stem:<môn>:<bài>:<chỉ số>`, không phân biệt hoa thường.
 *
 * CHỈ khớp khi đoạn thứ hai là mã một môn đã gỡ. Khoá lạ (`stem:` + mã không biết) KHÔNG bị coi
 * là của môn đã gỡ — giữ nguyên để người có thẩm quyền phân loại, không tự xoá nhầm dữ liệu.
 */
export function isRetiredSubjectSrsKey(key: string): boolean {
  const parts = key.toLowerCase().split(':')
  return parts.length >= 3 && parts[0] === 'stem' && RETIRED_SET.has(parts[1] ?? '')
}

/** Bỏ thẻ ôn của môn đã gỡ khỏi một kho SRS; các khoá khác giữ nguyên. */
export function withoutRetiredSubjectCards<T>(srs: Readonly<Record<string, T>>): Record<string, T> {
  return Object.fromEntries(Object.entries(srs).filter(([key]) => !isRetiredSubjectSrsKey(key)))
}
