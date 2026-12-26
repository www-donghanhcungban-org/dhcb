// packages/core-learner/cefrUnlock.ts — cấp CEFR của môn Anh mở cho người học.
//
// Từ docs/specs/2026-12-26-mien-phi-va-dong-gop.md, mọi cấp mở cho mọi tài khoản. Danh sách vẫn được server
// trả trong trường `cefrUnlocked` vì ứng dụng bản cũ đang mở đọc nó để vẽ ổ khoá.

const CEFR_LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const

export type CefrLevelId = (typeof CEFR_LEVEL_ORDER)[number]

/** Các cấp được mở, theo thứ tự A1→C2. Trả mảng mới mỗi lần để nơi gọi sửa được an toàn. */
export function computeUnlockedLevels(): CefrLevelId[] {
  return [...CEFR_LEVEL_ORDER]
}
