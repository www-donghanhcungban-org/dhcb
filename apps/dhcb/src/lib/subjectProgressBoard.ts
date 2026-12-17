// subjectProgressBoard — gom tiến độ CỦA TỪNG MÔN cho khối "Tiến độ theo môn" ở `/tien-do`.
//
// Đặc tả: docs/specs/2026-09-15-learning-ux-s12-on-lai-so-loi-tien-do.md AC-14 (S12-3).
//
// BA RÀNG BUỘC ĐỊNH HÌNH FILE NÀY:
//
// ① Con số chỉ đến từ BẰNG CHỨNG. Mỗi môn dựng cây mục lục bằng đúng adapter S07 mà trang môn
//    đang dùng, rồi `summarizeOutline` đếm. Không có đường tắt nào đọc thẳng localStorage rồi
//    tự cộng — thêm một đường đếm thứ hai là thêm một cách để hai trang nói hai số khác nhau.
//
// ② KHÔNG kéo dữ liệu môn vào chunk của Dashboard. Chương trình CEFR và chỉ mục Lập trình
//    được nạp bằng `import()` ĐỘNG (cùng khuôn với
//    `lib/intent/buildIntentOutlines.ts`), nên `/tien-do` vẫn mở nhanh và ngân sách bundle
//    của Dashboard gần như không đổi.
//
// ③ Một môn hỏng KHÔNG được làm trắng cả khối. Mỗi môn dựng trong `try` riêng; hỏng thì môn đó
//    vắng mặt, các môn khác vẫn hiện.
//
// KHÔNG gọi AI, không endpoint mới: chỉ đúng những nguồn dữ liệu đã có.
import type { Outline } from '@dhcb/core-contracts/outline'
import type { LockPlan } from '@dhcb/subject-programming/levelLock'
import { summarizeOutline, type SubjectProgressSummary } from './progressSummary'

export interface SubjectProgressCard {
  subjectId: string
  /** Tên môn cho người học — lấy từ dữ liệu môn, không tự đặt. */
  subjectLabel: string
  /** Nơi bấm vào để học tiếp đúng phạm vi đã đếm. */
  href: string
  summary: SubjectProgressSummary
}

/** Bậc mặc định khi môn Lập trình chưa có bằng chứng nào. */
const BAC_LAP_TRINH_MAC_DINH = 'p1'

async function theTiengAnh(uid: string): Promise<SubjectProgressCard | undefined> {
  const [
    { loadCefr },
    { loadFoundationIndex },
    { getDialogueTitlesByUnit },
    outline,
    cefrProgress,
    vocab,
    exam,
    today,
    storage,
  ] = await Promise.all([
    import('../data/cefrLoader'),
    import('../data/curriculumLoader'),
    import('../data/dialoguesLoader'),
    import('./outline/cefrOutline'),
    import('./cefrProgress'),
    import('./vocab'),
    import('./cefrExam'),
    import('./today/englishNext'),
    import('./storage'),
  ])
  const [levels, circles] = await Promise.all([loadCefr(), loadFoundationIndex()])
  const capDau = levels[0]
  if (!capDau) return undefined

  const learned = vocab.getLearnedWords(uid)
  const doneGrammar = cefrProgress.getDoneGrammar(uid)
  const circleById = Object.fromEntries(circles.map((c) => [c.id, c]))
  // Khoá cấp: SERVER là nguồn sự thật (migration 0077) — đọc lại bản đồ đã có, không tự tính.
  const lockedMap = cefrProgress.computeLockedMapFromServer(
    uid,
    [...levels],
    exam.getPassedExamLevels(uid),
  )

  // "Cấp hiện tại" = đúng cấp mà Trang chủ và "Hôm nay" đang mời học tiếp. Gọi lại `englishNext`
  // thay vì chép vòng lặp chọn cấp: hai nơi chọn khác nhau là hai câu trả lời khác nhau cho
  // cùng một câu hỏi.
  const levelId =
    today.englishNext({
      levels,
      circleById,
      learned,
      doneGrammar,
      lockedMap,
      isA: storage.getDirection() === 'A',
    }).levelId ?? capDau.id
  const level = levels.find((l) => l.id === levelId)
  if (!level) return undefined

  const chiSo = levels.findIndex((l) => l.id === level.id)
  const capTruoc = chiSo > 0 ? levels[chiSo - 1]?.id : undefined
  // Tên hội thoại từng unit — để "Hội thoại" chỉ tính XONG khi đã học hết (đặc tả 2026-10-09).
  // Tải lỗi thì bỏ qua: adapter khi đó không khẳng định "đã học hết", thẻ vẫn hiện.
  const dialogueTitlesByUnit = await getDialogueTitlesByUnit(level.units.map((u) => u.id)).catch(
    () => undefined,
  )
  const cay: Outline = outline.buildCefrOutline(level, {
    learned,
    doneGrammar,
    viewedDialogues: cefrProgress.getViewedDialogues(uid),
    learnedDialogues: cefrProgress.getLearnedDialogues(uid),
    ...(dialogueTitlesByUnit ? { dialogueTitlesByUnit } : {}),
    circles: new Map(circles.map((c) => [c.id, c])),
    lockedMap,
    ...(capTruoc ? { prevLevelId: capTruoc } : {}),
  })

  return {
    subjectId: 'english',
    subjectLabel: 'Tiếng Anh',
    href: today.duongDanCapCefr(level.id),
    summary: summarizeOutline(cay),
  }
}

async function theLapTrinh(uid: string, plan: LockPlan): Promise<SubjectProgressCard | undefined> {
  const [progOutline, progress, lock, next, routes, levels] = await Promise.all([
    import('./outline/programmingOutline'),
    import('./programmingProgress'),
    import('./programmingLevelLock'),
    import('./today/programmingNext'),
    import('./programmingRoutes'),
    import('@dhcb/subject-programming/curriculum'),
  ])

  const { lessons, state } = await progress.fetchProgressWithState(uid)
  // Bậc hiện tại = bậc `pickNextLesson` đang chỉ tới; chưa có bằng chứng nào thì là bậc đầu.
  const levelId =
    next.programmingNext({ progress: lessons }).picked?.levelId ?? BAC_LAP_TRINH_MAC_DINH
  const cay = progOutline.buildLevelOutline(levelId, {
    progress: lessons,
    // Tải hỏng → mọi bài là `unknown` → thẻ nói "chưa đo được", KHÔNG phải "0 bài đã xong".
    progressState: state,
    lockMap: lock.levelLockMap(uid, lessons, plan),
  })
  if (!cay) return undefined

  const level = levels.PROGRAMMING_LEVELS.find((l) => l.id === levelId)
  return {
    subjectId: 'programming',
    subjectLabel: 'Lập trình',
    href: level ? routes.duongDanBac(level) : '/goc-hoc-tap/programming',
    summary: summarizeOutline(cay),
  }
}

/**
 * Tiến độ của mọi môn có nội dung, dựng song song.
 *
 * @param uid id người học (khách cũng có id thật).
 * @param plan gói dịch vụ đã quy đổi (`effectivePlan`) — chỉ dùng cho luật khoá bậc Lập trình.
 * @returns các thẻ dựng được, theo thứ tự cố định; môn dựng hỏng bị bỏ qua.
 */
export async function buildSubjectProgressBoard(
  uid: string,
  plan: LockPlan,
): Promise<readonly SubjectProgressCard[]> {
  const cong = async (
    fn: () => Promise<SubjectProgressCard | undefined>,
  ): Promise<SubjectProgressCard | undefined> => {
    try {
      return await fn()
    } catch {
      // Một môn tải hỏng không được làm trắng cả khối — xem chú thích ③ đầu file.
      return undefined
    }
  }

  const [anh, lapTrinh] = await Promise.all([
    cong(() => theTiengAnh(uid)),
    cong(() => theLapTrinh(uid, plan)),
  ])
  return [anh, lapTrinh].filter((t): t is SubjectProgressCard => t !== undefined)
}
