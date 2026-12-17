// apps/dhcb/src/lib/retiredDeviceData.ts — Dọn dữ liệu bằng chứng của bốn môn đã gỡ khỏi
// localStorage của thiết bị (S4 của docs/specs/2026-12-17-go-bo-bon-mon.md).
//
// Vì sao dọn: bằng chứng bài STEM và HÀNG ĐỢI chờ gửi lại có chứa TRẢ LỜI THÔ của người học;
// mã đọc/gửi chúng đã xoá nên chúng chỉ còn nằm đó vô ích.
//
// BẢO THỦ có chủ đích — chỉ bỏ thứ nhận ra CHẮC CHẮN là của bốn môn:
//  - `dhcb_evidence_<uid>` (nhật ký) và `dhcb_evidence_pending_<uid>` (hàng đợi): mảng
//    `{ input, evidence, reason? }`; bỏ từng dòng có `subjectId` thuộc bốn môn.
//  - `dhcb_evidence_state_<uid>`: map khoá `<môn>:<bài>`; bỏ khoá có mã môn đã gỡ.
//  - Bản ghi lạ/hỏng/dạng khác thì GIỮ NGUYÊN (có thể do bản app mới hơn ở tab khác ghi).
// KHÔNG đụng `srs_<uid>` và IndexedDB: kho SRS dùng chung với Tiếng Anh và có bộ đệm bộ nhớ là
// nguồn sự thật của phiên; thẻ cũ đã bị lọc ở mọi đường đọc/ghi và máy chủ sẽ dọn (S5).
// Chạy lại an toàn (lần hai không đổi gì). Không import thư viện nặng — nạp động lúc khởi động.
import { EVIDENCE_LOG_PREFIX } from './storageKeyPrefixes'
import { isRetiredSubjectId } from '@dhcb/core-contracts/retiredSubjects'

function subjectOf(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null) return undefined
  const r = row as { input?: { subjectId?: unknown }; evidence?: { subjectId?: unknown } }
  const s = r.evidence?.subjectId ?? r.input?.subjectId
  return typeof s === 'string' ? s : undefined
}

/** Trả về nội dung mới cần ghi, `null` nếu phải xoá khoá, `undefined` nếu không đổi gì. */
function cleaned(text: string): string | null | undefined {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined // hỏng → để nguyên
  }
  if (Array.isArray(parsed)) {
    const kept = parsed.filter((row) => !isRetiredSubjectId(subjectOf(row)))
    if (kept.length === parsed.length) return undefined
    return kept.length === 0 ? null : JSON.stringify(kept)
  }
  if (typeof parsed === 'object' && parsed !== null) {
    const entries = Object.entries(parsed)
    const kept = entries.filter(([k]) => !isRetiredSubjectId(k.split(':')[0]?.toLowerCase()))
    if (kept.length === entries.length) return undefined
    return kept.length === 0 ? null : JSON.stringify(Object.fromEntries(kept))
  }
  return undefined
}

/**
 * Dọn bằng chứng bốn môn đã gỡ trong `store` (mặc định `localStorage`).
 * @returns số khoá đã sửa hoặc xoá.
 */
export function cleanRetiredEvidenceOnDevice(store: Storage | undefined = safeStore()): number {
  if (!store) return 0
  let changed = 0
  try {
    const keys: string[] = []
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i)
      // `dhcb_evidence_` là tiền tố chung của cả ba khoá (nhật ký, trạng thái, hàng đợi).
      if (key && key.startsWith(EVIDENCE_LOG_PREFIX)) keys.push(key)
    }
    for (const key of keys) {
      const text = store.getItem(key)
      if (text === null) continue
      const next = cleaned(text)
      if (next === undefined) continue
      if (next === null) store.removeItem(key)
      else store.setItem(key, next)
      changed += 1
    }
  } catch {
    // Hết dung lượng/bị chặn quyền: lần mở app sau thử lại, không làm hỏng việc khác.
  }
  return changed
}

function safeStore(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}
