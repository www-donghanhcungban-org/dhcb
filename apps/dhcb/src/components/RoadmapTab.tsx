// ──────────────────────────────────────────────────────────────────────
// BẢN ĐỒ LỘ TRÌNH — TỔNG QUAN 6 CẤP CEFR (A1 → C2)
//
// Là nội dung chính của trang /learning-path (Learn.tsx): mỗi cấp 1 thẻ
// (tiến độ từ vựng + ngữ pháp, nhãn "Bạn đang ở đây") —
// bấm vào để mở TRANG RIÊNG của cấp (/learning-path/a1…c2).
// Các màn chi tiết (bài ngữ pháp, flashcard, hội thoại) ở
// src/components/CefrLessonViews.tsx + src/pages/CefrLevelPage.tsx;
// các tab học (Hôm nay/Ôn SRS/Từ khó/Kiểm tra) ở src/components/StudyTabs.tsx.
// ──────────────────────────────────────────────────────────────────────

import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen,
  ChevronRight,
  CheckCircle2,
  GraduationCap,
  Layers,
  MapPin,
  Sparkles,
} from 'lucide-react'
import type { CefrLevel } from '../data/cefr'
import type { CircleSummary } from '../data/curriculum'
import { loadCefrOverview } from '../data/cefrOverviewLoader'
import { useAsyncLoad } from '../lib/useAsyncLoad'
import LoadError from './LoadError'
import {
  LOI_LO_TRINH_VI,
  LOI_LO_TRINH_EN,
  GOI_Y_LO_TRINH_VI,
  GOI_Y_LO_TRINH_EN,
} from '../lib/curriculumMessages'
import { getLearnedWords } from '../lib/vocab'
import { duongDanLoTrinh } from '../lib/englishRoutes'
import { getDoneGrammar, levelVocabCounts, levelGrammarCounts } from '../lib/cefrProgress'
import { getExamMap } from '../lib/cefrExam'
import { ACCENT } from '../lib/cefrAccent'

// % an toàn (0 khi total = 0).
const pct = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0)
// Giá trị rỗng ỔN ĐỊNH khi dữ liệu chưa về — để các `useMemo` phụ thuộc không tính lại mỗi render.
const NO_LEVELS: CefrLevel[] = []
const NO_CIRCLES: Record<string, CircleSummary> = {}

export default function RoadmapTab({ uid, isA }: { uid: string; isA: boolean }) {
  const nav = useNavigate()
  // [changelog 0602] Bản cũ `Promise.all(...).then(set)` không có nhánh lỗi: tải hỏng là kẹt
  // "Đang tải lộ trình…" vĩnh viễn. Nay lỗi → khối lỗi + Thử lại.
  const { state, retry } = useAsyncLoad(loadCefrOverview, {
    lang: isA ? 'vi' : 'en',
    errorMessage: isA ? LOI_LO_TRINH_VI : LOI_LO_TRINH_EN,
  })
  const overview = state.status === 'ready' ? state.data : null
  const levels = overview?.levels ?? NO_LEVELS
  const circleById = overview?.circleById ?? NO_CIRCLES
  const ready = overview !== null

  // `ready` là khóa invalidation thủ công (dữ liệu đọc từ localStorage)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const learned = useMemo(() => getLearnedWords(uid), [uid, ready])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const doneGrammar = useMemo(() => getDoneGrammar(uid), [uid, ready])
  // Kết quả thi cuối cấp (map levelId → kết quả) — cho huy hiệu "đã qua".
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const examMap = useMemo(() => getExamMap(uid), [uid, ready])

  if (state.status === 'error') {
    return (
      <LoadError
        message={state.message}
        onRetry={retry}
        lang={isA ? 'vi' : 'en'}
        hint={isA ? GOI_Y_LO_TRINH_VI : GOI_Y_LO_TRINH_EN}
      />
    )
  }
  if (!ready) {
    return (
      <div className="glass rounded-xl p-8 text-center animate-fade-in">
        <p className="text-zinc-400 text-sm">{isA ? 'Đang tải lộ trình…' : 'Loading roadmap…'}</p>
      </div>
    )
  }

  // Cấp "đang học" = cấp đầu tiên chưa xong 100% (từ vựng + ngữ pháp).
  const currentId = levels.find((l) => {
    const v = levelVocabCounts(l, circleById, learned)
    const g = levelGrammarCounts(l, doneGrammar)
    return v.done < v.total || g.done < g.total
  })?.id

  // [2026-09-05, đợt 2 "desktop giáo dục"] Trước đây 6 cấp CEFR xếp thành MỘT cột dọc ở mọi bề
  // rộng. Đo ở 1440px: trang cao 3332px, tức phải cuộn hơn ba màn hình mới nhìn hết A1→C2 —
  // trong khi đây chính là TẤM BẢN ĐỒ cho biết mình đang ở đâu, thứ đáng lẽ phải thấy trọn một
  // lần. Mỗi thẻ lại rộng ~1200px chỉ để chứa vài dòng "học xong bạn có thể…" ngắn.
  //
  // Từ 1024px xếp hai cột: bản đồ gọn còn khoảng một màn rưỡi và mỗi thẻ về đúng bề rộng mà
  // nội dung của nó cần. Dùng `lg:` thuần CSS được ở đây (khác các trang khác trong chuỗi này)
  // vì grid CHỈ đổi cách xếp chỗ — không nhân đôi phần tử nào trong DOM, nên không vướng bất
  // biến "một nhánh duy nhất" của `TwoPane`.
  //
  // `items-start`: các thẻ cao thấp khác nhau (số dòng "can-do" mỗi cấp một khác) nên để chúng
  // tự cao theo nội dung thay vì kéo dài bằng nhau — kéo bằng nhau sẽ chừa khoảng trống lớn
  // dưới thẻ ngắn.
  return (
    <div className="animate-fade-in grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
      {levels.map((level) => {
        const a = ACCENT[level.accent]
        const v = levelVocabCounts(level, circleById, learned)
        const g = levelGrammarCounts(level, doneGrammar)
        const grammarTotal = level.units.reduce((s, u) => s + u.grammar.length, 0)
        const started = v.done > 0 || g.done > 0
        const complete = v.done >= v.total && g.done >= g.total && v.total > 0
        const isCurrent = level.id === currentId
        const exam = examMap[level.id]

        return (
          <div
            key={level.id}
            className={`glass rounded-2xl p-4 border ${isCurrent ? a.ring : 'border-transparent'}`}
          >
            <div className="flex items-start gap-3">
              {/* Badge cấp */}
              <div
                className={`w-11 h-11 rounded-xl ${a.soft} border ${a.ring} flex items-center justify-center shrink-0`}
              >
                <span className={`text-sm font-bold ${a.text}`}>{level.id}</span>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="font-bold text-white text-base leading-tight">
                    {isA ? level.titleVi : level.titleEn}
                  </h2>
                  {isCurrent && (
                    <span
                      className={`flex items-center gap-1 text-[0.6875rem] font-semibold px-2 py-0.5 rounded-full ${a.soft} ${a.text}`}
                    >
                      <MapPin className="w-3 h-3" />
                      {isA ? 'Bạn đang ở đây' : 'You are here'}
                    </span>
                  )}
                  {complete && (
                    <span
                      className={`flex items-center gap-1 text-[0.6875rem] font-semibold px-2 py-0.5 rounded-full ${a.soft} ${a.text}`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {isA ? 'Hoàn thành' : 'Done'}
                    </span>
                  )}
                  {/* Huy hiệu "đã thi qua cấp" — kèm điểm cao nhất */}
                  {exam?.passed && (
                    <span className="flex items-center gap-1 text-[0.6875rem] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 theme-light:text-amber-800">
                      <GraduationCap className="w-3 h-3" />
                      {isA ? `Đã qua · ${exam.bestPct}%` : `Passed · ${exam.bestPct}%`}
                    </span>
                  )}
                </div>
                <p className="text-sm text-zinc-400 mt-0.5">{level.subtitleVi}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" /> {level.units.length}{' '}
                    {isA ? 'chủ đề' : 'units'}
                  </span>
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" /> {grammarTotal}{' '}
                    {isA ? 'bài ngữ pháp' : 'grammar'}
                  </span>
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> {v.total} {isA ? 'từ' : 'words'}
                  </span>
                </div>
              </div>
            </div>

            {/* 2 thanh tiến độ mini */}
            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-zinc-400">{isA ? 'Từ vựng' : 'Vocab'}</span>
                <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${a.bar} transition-[width]`}
                    style={{ width: `${pct(v.done, v.total)}%` }}
                  />
                </div>
                <span className={`w-10 shrink-0 text-right font-semibold ${a.text}`}>
                  {pct(v.done, v.total)}%
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 text-zinc-400">{isA ? 'Ngữ pháp' : 'Grammar'}</span>
                <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${a.bar} transition-[width]`}
                    style={{ width: `${pct(g.done, g.total)}%` }}
                  />
                </div>
                <span className={`w-10 shrink-0 text-right font-semibold ${a.text}`}>
                  {pct(g.done, g.total)}%
                </span>
              </div>
            </div>

            {/* Mục tiêu can-do — luôn hiện sẵn, không cần bấm xổ xuống */}
            <div className="mt-3 pt-3 border-t border-zinc-800/80">
              <p className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <Sparkles className={`w-3.5 h-3.5 shrink-0 ${a.text}`} />
                {isA ? 'Học xong, bạn có thể…' : "After this level, you'll be able to…"}
              </p>
              <ul className="space-y-1.5 mt-2.5">
                {level.canDo.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-zinc-300 leading-snug">
                    <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${a.text}`} />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Vào trang cấp */}
            <button
              onClick={() => nav(duongDanLoTrinh(level.id))}
              className="tap-44-y mt-3 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-accent-500/20 hover:bg-accent-500/30 text-accent-300 theme-light:text-accent-800 text-sm font-medium transition"
            >
              {complete
                ? isA
                  ? 'Ôn lại'
                  : 'Review'
                : started
                  ? isA
                    ? 'Tiếp tục học'
                    : 'Continue'
                  : isA
                    ? 'Bắt đầu học'
                    : 'Start'}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
