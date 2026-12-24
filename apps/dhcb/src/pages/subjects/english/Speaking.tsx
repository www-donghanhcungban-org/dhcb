import type { CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import CrisisSupportCard from '../../../components/CompanionStudios/CrisisSupportCard'
import { scrollToLatest } from '../../../lib/revealSupportCard'
import { publishSafetyNotice } from '../../../lib/safetyNotice'
import { holdLessonAudio } from '../../../lib/lessonAudioOwnership'
import { assistantSpeech } from '../../../lib/assistantSpeech'
import { voiceMetrics } from '../../../lib/voiceMetricsLocal'
import type { TurnHandle } from '../../../lib/voiceMetrics'
import type { Reason, Status, TurnOptions } from '@dhcb/core-contracts/voiceMetrics'
import { buttonClass } from '@core/buttonStyles'
import { getStoredToken } from '@core/authHeader'
import { Fragment, useState, useRef, useEffect, useMemo, useLayoutEffect, useCallback } from 'react'
import { thongDiepLoiThanThien } from '../../../lib/friendlyError'
import { duongDanMonTiengAnh } from '../../../lib/subjectsHost'
import { useSearchParams } from 'react-router-dom'
import { usePageTitle } from '../../../lib/usePageTitle'
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ChevronDown,
  Plus,
  Send,
  Award,
  Sparkles,
} from 'lucide-react'
import Layout from '../../../components/Layout'
import EvaluationResultView from '../../../components/EvaluationResultView'
import { saveSpeakingSession, getUsage, incrementUsage, getDirection } from '../../../lib/storage'
import { checkNewAchievements, achievementMessage } from '../../../lib/achievements'
import { addMistake, scheduleMistakeSync } from '../../../lib/mistakes'
import { reportTutorFeedback } from '../../../lib/tutorFeedback'
import { useAuth } from '../../../context/useAuth'
import { useToast } from '@core/ToastProvider'
import { useCloudSync } from '../../../lib/useCloudSync'
import { useApiThrottle } from '../../../lib/useApiThrottle'
import { useIsDesktopViewport } from '../../../lib/useIsDesktopViewport'
import { useVisualViewportHeight } from '../../../lib/useVisualViewportHeight'
import { useOnboarding } from '../../../lib/onboarding'
import { callClaude, parseJson, hasNumberFields } from '../../../lib/ai'
import {
  speakingSystemPrompt,
  speakingFullEvaluationPrompt,
  situationLabel,
} from '../../../prompts'
import { startListening, isSTTSupported, type StopListening } from '../../../lib/stt'
import { startRecording, isRecordingSupported, type Recorder } from '../../../lib/sttServer'
import { speakBilingual, stopSpeaking, isTTSSupported, getRatePref } from '../../../lib/tts'
import { effectivePlan } from '../../../lib/promo'
import { hasReachedDailyLimit } from '../../../lib/appSettings'
import { haptics } from '../../../lib/haptics'
import {
  SITUATIONS,
  LEVELS,
  type Level,
  type SpeakingSession,
  type Message,
  type Direction,
  type EvaluationResult,
} from '../../../types'
import { MAIN_CONTENT_ID } from '@core/PageShell'

// Số lượt trao đổi tối thiểu trước khi cho phép chấm điểm — tránh chấm khi mới 1 câu.
const MIN_TURNS_TO_GRADE = 3

// Chỉ gửi N tin nhắn GẦN NHẤT lên AI mỗi lượt hội thoại (không phải lúc chấm điểm cả phiên) —
// hội thoại càng dài, gửi nguyên lịch sử càng tốn token gần như bậc hai. Vẫn lưu đủ session
// để hiển thị UI, chỉ cắt phần gửi AI. Chấm điểm (endAndGrade) vẫn dùng TOÀN BỘ lịch sử.
const MAX_AI_HISTORY = 20

// JSON trả về từ AI — dùng chung cho cả 2 chiều
// Chiều A: speech=EN, feedback=VI | Chiều B: speech=VI, feedback=EN
interface AIResponse {
  speech: string
  feedback: string
  corrected: string
}

// Đổi mã lỗi của Web Speech API sang thông điệp dễ hiểu cho người dùng.
function sttErrorMessage(code: string, isA: boolean): string {
  switch (code) {
    case 'no-speech':
      return isA
        ? 'Không nghe thấy giọng nói — thử nói lại gần micro hơn.'
        : "Didn't hear anything — try speaking closer to the mic."
    case 'not-allowed':
    case 'service-not-allowed':
      return isA
        ? 'Bị chặn quyền micro. Hãy cho phép micro trong cài đặt trình duyệt.'
        : 'Microphone blocked. Please allow mic access in browser settings.'
    case 'audio-capture':
      return isA
        ? 'Không tìm thấy micro. Kiểm tra thiết bị ghi âm.'
        : 'No microphone found. Check your recording device.'
    case 'network':
      return isA
        ? 'Lỗi mạng khi nhận diện giọng nói — thử lại.'
        : 'Network error during recognition — please try again.'
    default:
      return isA ? `Lỗi nhận diện giọng nói (${code}).` : `Speech recognition error (${code}).`
  }
}

// ── Setup Screen ─────────────────────────────────────────────────────────
function SetupScreen({
  onStart,
  loading,
  error,
  dir,
  defaultLevel,
  practiceWords,
}: {
  onStart: (s: string, l: Level) => void
  loading: boolean
  error: string
  dir: Direction
  // Trình độ khai lúc onboarding (U-3) — làm mặc định thay vì cứng 'intermediate'
  defaultLevel?: Level
  // Từ mục tiêu đến từ màn "xong batch" của lộ trình (?words=..., đề xuất B)
  practiceWords?: string[]
}) {
  const [situation, setSituation] = useState('small_talk')
  const [level, setLevel] = useState<Level>(defaultLevel ?? 'intermediate')
  // Onboarding có thể về TRỄ (thiết bị mới phải fetch DB) — chỉ áp lại mặc định
  // khi người dùng CHƯA tự bấm chọn, tránh ghi đè lựa chọn tay.
  const levelTouched = useRef(false)
  useEffect(() => {
    if (defaultLevel && !levelTouched.current) setLevel(defaultLevel)
  }, [defaultLevel])
  const isA = dir === 'A'

  return (
    // [2026-09-05, đợt 3 "desktop giáo dục"] `justify-center` bỏ đi, thay bằng `justify-start`
    // + `lg:pt-2`. Ở màn cao 900px, căn giữa theo chiều dọc đẩy thẻ cài đặt xuống quá nửa
    // trang: đo được nút "Bắt đầu luyện nói" nằm ở y≈766 trong khi tiêu đề trang ở y≈95, tức
    // gần 700px trống ở giữa. Trên điện thoại căn giữa là đúng (màn ngắn, nội dung vừa khít),
    // nên chỉ đổi từ `lg` trở lên.
    <div className="flex-1 flex flex-col items-center justify-center lg:justify-start lg:pt-2 px-4 py-10 lg:py-6 overflow-y-auto">
      <div className="w-18 h-18 rounded-3xl bg-gradient-to-br from-sky-500 via-cyan-500 to-indigo-600 flex items-center justify-center mb-5 shadow-xl animate-scale-in p-4">
        <Mic className="w-9 h-9 text-white drop-shadow-md" />
      </div>
      {/* [2026-09-05, đợt 3] Bỏ thẻ `<h2>` "Luyện nói song ngữ" vốn nhắc lại NGUYÊN VĂN tiêu đề
          `PageHeader` ngay phía trên (thấy rõ trong ảnh chụp 1440px: cùng một câu, hai lần,
          cách nhau ~300px). Phụ đề bên dưới thì GIỮ — nó nói thêm cơ chế hai giọng, là thông
          tin thật chứ không phải nhắc lại. */}
      <p className="text-zinc-400 text-sm mb-2 text-center max-w-xs animate-fade-in delay-100">
        {isA ? (
          <>
            Nói tiếng Anh · AI trả lời bằng <strong className="text-zinc-200">giọng Anh</strong> ·
            Sửa lỗi bằng <strong className="text-zinc-200">giọng Việt</strong>
          </>
        ) : (
          <>
            Speak Vietnamese · AI replies in{' '}
            <strong className="text-zinc-200">Vietnamese voice</strong> · Corrects in{' '}
            <strong className="text-zinc-200">English voice</strong>
          </>
        )}
      </p>

      {!(isRecordingSupported() || isSTTSupported()) && (
        <div className="mt-3 mb-2 text-amber-400 theme-light:text-amber-800 text-xs bg-amber-500/10 border border-amber-500/25 rounded-2xl px-4 py-3 text-center max-w-sm animate-fade-in delay-150 shadow-sm">
          {isA ? (
            <>
              Trình duyệt không hỗ trợ giọng nói. Dùng <strong>Chrome</strong> hoặc{' '}
              <strong>Edge</strong>. Bạn vẫn có thể <strong>gõ tay</strong>.
            </>
          ) : (
            <>
              Browser doesn't support mic. Use <strong>Chrome</strong> or <strong>Edge</strong>. You
              can still <strong>type</strong>.
            </>
          )}
        </div>
      )}

      <div className="w-full max-w-sm space-y-4.5 mt-4 animate-fade-up delay-200 bg-zinc-900/80 border border-zinc-800/80 rounded-3xl p-5 shadow-xl backdrop-blur-md">
        {/* Từ mục tiêu từ lộ trình — AI sẽ dẫn dắt để học viên DÙNG các từ này */}
        {practiceWords && practiceWords.length > 0 && (
          <div className="bg-teal-500/10 border border-teal-500/30 rounded-2xl px-4 py-3">
            <p className="text-xs font-bold text-teal-300 theme-light:text-teal-800 mb-1">
              🎯{' '}
              {isA
                ? `Luyện ${practiceWords.length} từ vừa học`
                : `Practice ${practiceWords.length} new words`}
            </p>
            <p className="text-xs text-zinc-300 break-words">{practiceWords.join(' · ')}</p>
          </div>
        )}
        <div>
          <label
            htmlFor="speaking-situation"
            className="text-xs font-semibold text-zinc-300 mb-2 block"
          >
            {isA ? 'Tình huống giao tiếp' : 'Situation'}
          </label>
          <div className="relative">
            <select
              id="speaking-situation"
              value={situation}
              onChange={(e) => setSituation(e.target.value)}
              className="w-full bg-zinc-950/90 border border-zinc-800 rounded-2xl px-4 py-3.5 text-sm text-white appearance-none outline-none focus:border-sky-500/70 transition shadow-inner"
            >
              {SITUATIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {isA ? s.labelA : s.labelB}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-zinc-300 mb-2 block">
            {isA ? 'Trình độ của bạn' : 'Your level'}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {LEVELS.map((l) => (
              <button
                key={l.value}
                onClick={() => {
                  levelTouched.current = true
                  setLevel(l.value)
                }}
                aria-pressed={level === l.value}
                className={buttonClass({
                  variant: level === l.value ? 'primary' : 'ghost',
                })}
              >
                {isA ? l.labelA : l.labelB}
              </button>
            ))}
          </div>
          {/* [2026-09-22] Đồng bộ với trang Trò chuyện: mỗi mức có một dòng giải thích. */}
          <p className="text-xs text-zinc-400 mt-2 text-center">
            {isA
              ? LEVELS.find((l) => l.value === level)?.descA
              : LEVELS.find((l) => l.value === level)?.descB}
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-2xl px-4 py-3 text-xs text-red-400 theme-light:text-red-700">
            {error}
          </div>
        )}

        <button
          onClick={() => onStart(situation, level)}
          disabled={loading}
          aria-label={isA ? 'Bắt đầu luyện nói' : 'Start speaking practice'}
          className={buttonClass({
            fullWidth: true,
            size: 'lg',
            className: 'mt-2',
          })}
        >
          {loading ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              {isA ? 'Đang kết nối AI...' : 'Connecting to AI...'}
            </>
          ) : isA ? (
            'Bắt đầu luyện nói →'
          ) : (
            'Start speaking →'
          )}
        </button>
      </div>
    </div>
  )
}

// Đang phát audio của tin nhắn nào (msgId) — phần nào (speech/feedback) — từ thứ mấy.
// Dùng để karaoke sáng chữ đúng nhịp cả khi AI vừa trả lời (tự phát) lẫn khi bấm "Nghe lại".
interface SpkWordSync {
  msgId: string
  field: 'speech' | 'feedback'
  wordIdx: number | null
}

// Text sáng từng chữ kiểu karaoke khi đang là đoạn audio đang phát — giống cách WordText
// (src/pages/Lessons.tsx) làm, tách riêng vì SpeakBubble không dùng KaraokeText (nút "Nghe lại"
// phát TUẦN TỰ cả speech lẫn feedback qua speakBilingual, không phải phát 1 đoạn độc lập).
function HighlightText({
  text,
  active,
  wordIdx,
  className,
  highlightClass = 'bg-sky-500/25 text-sky-200 theme-light:text-sky-900',
}: {
  text: string
  active: boolean
  wordIdx: number | null
  className: string
  highlightClass?: string
}) {
  if (!active) return <span className={className}>{text}</span>
  const parts = text.split(/(\s+)/)
  let wi = 0
  return (
    <span className={className}>
      {parts.map((part, i) => {
        // Bỏ qua đoạn rỗng '' (chỉ sinh ở đầu/cuối text) để chỉ số từ khớp bộ đếm audio.
        if (part === '') return null
        if (/^\s+$/.test(part)) return <span key={i}>{part}</span>
        const thisIdx = wi++
        return (
          <span
            key={i}
            className={
              thisIdx === wordIdx ? `rounded px-0.5 font-medium transition ${highlightClass}` : ''
            }
          >
            {part}
          </span>
        )
      })}
    </span>
  )
}

// SpeakFeedbackBlock — khung "✅ sửa lỗi & giải thích" DÙNG CHUNG giữa SpeakBubble (mobile,
// gắn ngay dưới từng lượt nói của AI) và SpeakFeedbackPanel (desktop, gom vào cột phải).
// Tách ra để vote 👍👎 và karaoke chạy y hệt ở cả hai nơi mà không viết trùng logic.
function SpeakFeedbackBlock({
  msg,
  wordSync,
  dir,
  userId,
  userInput,
}: {
  msg: Message
  wordSync: SpkWordSync | null
  dir: Direction
  userId: string
  userInput: string
}) {
  // Vòng phản hồi người dùng (mục ⑤ T3) — mỗi tin nhắn vote tối đa 1 lần, chỉ lưu cục bộ
  // (không lưu Supabase trạng thái đã vote, mất khi tải lại trang là chấp nhận được).
  const [voted, setVoted] = useState<'up' | 'down' | null>(null)

  const handleVote = (vote: 'up' | 'down') => {
    if (voted) return
    setVoted(vote)
    // Chỉ ghi DB khi tín hiệu ÂM (👎) — 👍 chỉ đổi UI, không gọi API (quyết định đã chốt).
    if (vote === 'down') {
      void reportTutorFeedback(userId, 'speaking', userInput, msg.feedbackVi ?? '')
    }
  }

  const feedbackActive = wordSync?.msgId === msg.id && wordSync.field === 'feedback'

  return (
    <div className="bg-amber-500/10 border border-amber-500/25 border-l-4 border-l-amber-400 rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-inner">
      <div className="flex items-start gap-2">
        <span className="text-amber-400 theme-light:text-amber-800 font-bold shrink-0 mt-0.5">
          ✅
        </span>
        <HighlightText
          text={assistantSpeech(msg.feedbackVi ?? '', dir === 'A' ? 'vi-VN' : 'en-US')}
          active={feedbackActive}
          wordIdx={wordSync?.wordIdx ?? null}
          className="text-amber-200 theme-light:text-amber-800 font-medium flex-1"
          highlightClass="bg-amber-500/25 text-amber-100 theme-light:text-amber-900"
        />
        {/* Vote nhận xét đúng/sai — mục ⑤ T3, xem tutorFeedback.ts.
            Emoji thô (không phải icon lucide) — tránh phình vendor-ui chunk
            chỉ vì 2 icon dùng đúng 1 chỗ, và nhất quán với ✅ ngay cạnh đây. */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleVote('up')}
            disabled={!!voted}
            aria-label={dir === 'A' ? 'Nhận xét đúng' : 'Feedback is correct'}
            className={`h-9 w-9 flex items-center justify-center rounded-full text-xs transition ${
              voted === null
                ? 'opacity-60 hover:opacity-100 hover:bg-amber-500/15'
                : voted === 'up'
                  ? 'scale-110'
                  : 'disabled:opacity-25'
            }`}
          >
            👍
          </button>
          <button
            type="button"
            onClick={() => handleVote('down')}
            disabled={!!voted}
            aria-label={dir === 'A' ? 'Nhận xét sai/thiếu' : 'Feedback is wrong/incomplete'}
            className={`h-11 w-11 flex items-center justify-center rounded-full text-xs transition ${
              voted === null
                ? 'opacity-60 hover:opacity-100'
                : voted === 'down'
                  ? ''
                  : 'disabled:opacity-25'
            }`}
          >
            👎
          </button>
        </div>
      </div>
      {voted === 'down' && (
        <p className="text-[0.6875rem] text-zinc-500 mt-1 pl-5">
          {dir === 'A' ? 'Đã ghi nhận, cảm ơn bạn!' : 'Recorded, thank you!'}
        </p>
      )}
      {msg.correctedEn && (
        <p className="text-accent-400 theme-light:text-accent-800 mt-1.5 pl-4">
          → {msg.correctedEn}
        </p>
      )}
    </div>
  )
}

// SpeakFeedbackPanel — cột "Sửa lỗi & giải thích" bên phải ở DESKTOP. Cha chỉ render khi
// `isDesktop` true, và SpeakBubble khi đó KHÔNG render bản inline nữa — không lọc bằng CSS
// `hidden lg:flex` vì ẩn bằng CSS vẫn để cả hai bản tồn tại trong DOM, gây trùng nội dung cho
// trình đọc màn hình và strict-mode violation của Playwright (xem Chat.tsx cùng lý do).
function SpeakFeedbackPanel({
  messages,
  wordSync,
  dir,
  userId,
}: {
  messages: Message[]
  wordSync: SpkWordSync | null
  dir: Direction
  userId: string
}) {
  const items = messages
    .map((m, i) => {
      if (m.role !== 'assistant' || !m.feedbackVi) return null
      const userInput = messages[i - 1]?.role === 'user' ? messages[i - 1]!.content : ''
      return { msg: m, userInput }
    })
    .filter((x): x is { msg: Message; userInput: string } => x !== null)

  return (
    <aside className="flex w-72 xl:w-80 shrink-0 flex-col min-h-0">
      <div className="shrink-0 pb-2">
        <p className="text-[0.6875rem] font-bold text-zinc-400">
          {dir === 'A' ? 'Sửa lỗi & giải thích' : 'Corrections & explanations'}
        </p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
        {items.length === 0 ? (
          <p className="text-xs text-zinc-500 italic">
            {dir === 'A'
              ? 'Chưa có lỗi nào cần sửa — cứ nói tiếp nhé!'
              : 'No corrections yet — keep speaking!'}
          </p>
        ) : (
          items.map((it) => (
            <div key={it.msg.id}>
              {it.userInput && (
                <p
                  className="text-[0.6875rem] text-zinc-500 mb-1 truncate px-0.5"
                  title={it.userInput}
                >
                  “{it.userInput}”
                </p>
              )}
              <SpeakFeedbackBlock
                msg={it.msg}
                wordSync={wordSync}
                dir={dir}
                userId={userId}
                userInput={it.userInput}
              />
            </div>
          ))
        )}
      </div>
    </aside>
  )
}

// ── Speak Bubble ───────────────────────────────────────────────────────
function SpeakBubble({
  msg,
  onPlay,
  isNew,
  wordSync,
  dir,
  userId,
  userInput,
  isDesktop,
}: {
  msg: Message
  onPlay?: () => void
  isNew?: boolean
  wordSync: SpkWordSync | null
  dir: Direction
  // uid học viên — dùng để ghi vòng phản hồi (mục ⑤ T3) khi bấm 👎
  userId: string
  // câu học viên vừa nói NGAY TRƯỚC tin nhắn AI này — làm user_input khi ghi phản hồi
  userInput: string
  // true ở desktop (≥1024px) — khi đó cột SpeakFeedbackPanel đã hiện lời sửa/giải thích này
  // rồi nên bong bóng KHÔNG render lại (tránh trùng DOM).
  isDesktop: boolean
}) {
  if (msg.role === 'user') {
    return (
      <div className={`flex justify-end ${isNew ? 'animate-fade-in' : ''}`}>
        <div className="max-w-[82%] sm:max-w-[75%] bg-gradient-to-r from-sky-600 to-indigo-600 text-white rounded-3xl rounded-tr-xs px-5 py-3.5 text-sm leading-relaxed shadow-md break-words">
          {msg.content}
        </div>
      </div>
    )
  }
  const speechActive = wordSync?.msgId === msg.id && wordSync.field === 'speech'
  return (
    <div className={`flex justify-start ${isNew ? 'animate-fade-in' : ''}`}>
      <div className="max-w-[88%] sm:max-w-[78%] space-y-2.5">
        {/* Loa "Nghe lại" đặt BÊN TRÁI văn bản, căn với dòng đầu — thống nhất với
            chuẩn KaraokeText ở mọi trang khác; tap-44 đảm bảo vùng chạm ≥ 44px. */}
        <div className="bg-zinc-900/90 text-zinc-100 rounded-3xl rounded-tl-xs p-4.5 text-sm leading-relaxed border border-zinc-800/80 flex items-start gap-3 break-words shadow-sm">
          {onPlay && (
            <button
              onClick={onPlay}
              title="Nghe lại"
              aria-label="Nghe lại"
              className="tap-44 shrink-0 w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-400 theme-light:text-sky-900 hover:bg-sky-500/25 transition mt-0.5 shadow-inner"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          )}
          <HighlightText
            text={assistantSpeech(msg.speechEn ?? '', dir === 'A' ? 'en-US' : 'vi-VN')}
            active={speechActive}
            wordIdx={wordSync?.wordIdx ?? null}
            className="flex-1 min-w-0 font-medium"
          />
        </div>
        {/* Chỉ hiện ở MOBILE/TABLET (<1024px) — desktop xem cột SpeakFeedbackPanel bên phải.
            Gate bằng JS (`isDesktop`), không phải class `lg:hidden` — xem comment ở prop. */}
        {msg.feedbackVi && !isDesktop && (
          <SpeakFeedbackBlock
            msg={msg}
            wordSync={wordSync}
            dir={dir}
            userId={userId}
            userInput={userInput}
          />
        )}
      </div>
    </div>
  )
}

function TypingDots() {
  return (
    <div className="flex justify-start animate-fade-in">
      <div className="bg-zinc-800/80 rounded-2xl rounded-bl-sm px-4 py-3 border border-zinc-700/30">
        <div className="flex gap-1 items-center h-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="w-1.5 h-1.5 bg-zinc-500 rounded-full animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// Tạo Message mới kèm id ngẫu nhiên + mốc thời gian — đặt NGOÀI component để
// React Compiler không coi crypto.randomUUID/Date.now là gọi trong lúc render
// (các hàm này chỉ chạy trong event handler async).
function newMessage(fields: Omit<Message, 'id' | 'timestamp'>): Message {
  return { ...fields, id: crypto.randomUUID(), timestamp: Date.now() }
}

// Mốc thời gian hiện tại (ms) — tách ra ngoài component, lý do như newMessage.
function currentTimeMs(): number {
  return Date.now()
}

interface SpeakingScope {
  readonly key: string
  readonly userId: string
  readonly dir: Direction
  readonly sessionMarker: string | null
}

type SpeakingPhase = 'permission' | 'recording' | 'completing' | 'stt' | 'confirm' | 'ai'

interface SpeakingTurn {
  readonly metrics: TurnHandle
  readonly scope: SpeakingScope
  readonly controller: AbortController
  readonly releaseAudio: () => void
}

interface SpeakingPlayback {
  readonly metrics: TurnHandle
  readonly scope: SpeakingScope
  readonly turn?: SpeakingTurn
}

// ── Main Speaking page ──────────────────────────────────────────────────
export default function Speaking() {
  usePageTitle('Luyện nói song ngữ | Môn tiếng Anh · Đồng Hành Cùng Bạn')
  const user = useAuth().user! // RequireAuth đã đảm bảo có user trước khi vào trang
  const toast = useToast()
  useCloudSync(user.id) // kéo lịch sử + lượt dùng từ Supabase khi mở trang
  const onboarding = useOnboarding(user.id) // trình độ khai lúc onboarding (U-3)
  const dir: Direction = getDirection()
  const isA = dir === 'A'
  // 1 listener DUY NHẤT cho cả trang — SpeakBubble/SpeakFeedbackPanel nhận qua prop.
  const isDesktop = useIsDesktopViewport()

  // Từ mục tiêu từ màn "xong batch" của lộ trình (?words=a,b,c — đề xuất B, V-3).
  // Cap 20 từ để prompt không phình; đọc 1 lần khi vào trang.
  const [searchParams] = useSearchParams()
  const practiceWords = useMemo(
    () =>
      (searchParams.get('words') ?? '')
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean)
        .slice(0, 20),
    [searchParams],
  )

  // Chiều A: STT tiếng Anh, TTS speech=EN + feedback=VI
  // Chiều B: STT tiếng Việt, TTS speech=VI + feedback=EN
  const sttLang = isA ? ('en' as const) : ('vi' as const)

  const [session, setSession] = useState<SpeakingSession | null>(null)
  // Thẻ số hỗ trợ của phiên này: chỉ ở bộ nhớ, không lưu vào lịch sử.
  const [support, setSupport] = useState<{
    sessionId: string
    afterId: string
    notice: CompanionSafetyNotice
  } | null>(null)
  const [recording, setRecording] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [loading, setLoading] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState('')
  const [limitHit, setLimitHit] = useState(false)
  const [muted, setMuted] = useState(false)
  const [typedInput, setTypedInput] = useState('')
  const [processing, setProcessing] = useState(false) // đang gửi audio lên server nhận diện
  const [lastIdx, setLastIdx] = useState(-1)
  const [throttleCountdown, setThrottleCountdown] = useState(0)
  // Karaoke: tin nhắn/phần/từ nào đang phát (xem SpkWordSync + HighlightText ở trên).
  const [wordSync, setWordSync] = useState<SpkWordSync | null>(null)
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null)
  const [evaluating, setEvaluating] = useState(false)
  // Câu vừa ghi âm/nhận diện xong, chờ người dùng xác nhận trước khi gửi AI —
  // đếm ngược PENDING_CONFIRM_S rồi tự gửi, hoặc bấm "Ghi lại" để xoá và ghi âm lại.
  const [pendingConfirm, setPendingConfirm] = useState<string | null>(null)
  const [pendingCountdown, setPendingCountdown] = useState(0)
  const stopRecRef = useRef<{
    owner: SpeakingTurn
    stop: StopListening
  } | null>(null)
  const recorderRef = useRef<{
    owner: SpeakingTurn
    recorder: Recorder
  } | null>(null)
  const recTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const supportRef = useRef<HTMLElement>(null) // chỉ gắn khi lượt MỚI NHẤT có thẻ
  const scopeRef = useRef<SpeakingScope | null>(null)
  const turnRef = useRef<SpeakingTurn | null>(null)
  const phaseRef = useRef<SpeakingPhase | null>(null)
  const loadingOwnerRef = useRef<SpeakingTurn | null>(null)
  const playbackRef = useRef<SpeakingPlayback | null>(null)
  const mutedRef = useRef(muted)
  const sessionMarker = getStoredToken()
  const scopeKey = JSON.stringify([user.id, dir, sessionMarker])
  const [observedScope, setObservedScope] = useState(scopeKey)
  if (observedScope !== scopeKey) {
    setObservedScope(scopeKey)
    setSession(null)
    setRecording(false)
    setProcessing(false)
    setTranscript('')
    setPendingConfirm(null)
    setPendingCountdown(0)
    setLoading(false)
    setEvaluating(false)
    setEvaluation(null)
    setSpeaking(false)
    setWordSync(null)
    setError('')
    setTypedInput('')
    setLimitHit(false)
    setLastIdx(-1)
  }
  const MAX_REC_MS = 60_000 // tự dừng ghi âm server sau 60s (tránh micro mở vô tận)
  const PENDING_CONFIRM_S = 2 // số giây chờ xác nhận trước khi tự gửi câu vừa ghi âm
  // Ưu tiên ghi âm gửi server (chính xác, đa trình duyệt); Web Speech chỉ là dự phòng.
  const canRecord = isRecordingSupported()
  const sttSupported = canRecord || isSTTSupported()

  // Rate limit chặn double-click/bão request — giới hạn lượt/ngày đã cap riêng
  // qua daily_usage nên throttle chỉ cần mức nhẹ (mặc định 5s của hook).
  const { isThrottled, throttle } = useApiThrottle({
    onCountdown: setThrottleCountdown,
  })

  // Lời đáp đứng ngay sau câu của người học; AI hỏng (chưa có lời đáp) thì thẻ nằm dưới câu đó.
  const messageCount = session?.messages.length ?? 0
  const flaggedIdx = session?.messages.findIndex((m) => m.id === support?.afterId) ?? -1
  const supportIdx = flaggedIdx < 0 ? -1 : Math.min(flaggedIdx + 1, messageCount - 1)
  const supportIsLatest = supportIdx >= 0 && supportIdx === messageCount - 1
  useEffect(() => {
    scrollToLatest(supportRef.current, bottomRef.current)
  }, [messageCount, loading, supportIsLatest])

  // Bàn phím ảo iOS KHÔNG làm `100dvh` co lại → thanh điều khiển ghi âm bị che.
  const { height: viewportHeight, keyboardOpen } = useVisualViewportHeight()

  useEffect(() => {
    if (keyboardOpen) scrollToLatest(supportRef.current, bottomRef.current)
  }, [keyboardOpen])

  const releaseTurn = useCallback((status: Status = 'cancelled', reason: Reason = 'superseded') => {
    const owner = turnRef.current
    const capture = recorderRef.current
    const native = stopRecRef.current
    // Đóng identity trước mọi callback đồng bộ từ abort/stop.
    turnRef.current = null
    phaseRef.current = null
    loadingOwnerRef.current = null
    recorderRef.current = null
    stopRecRef.current = null
    owner?.metrics.end(status, reason)
    owner?.controller.abort()
    owner?.releaseAudio()
    capture?.recorder.cancel()
    native?.stop()
    if (recTimerRef.current) clearTimeout(recTimerRef.current)
    if (pendingTimerRef.current) clearInterval(pendingTimerRef.current)
    recTimerRef.current = null
    pendingTimerRef.current = null
  }, [])
  const releasePlayback = useCallback((reason: Reason = 'unknown') => {
    const playback = playbackRef.current
    if (playback && !playback.turn) playback.metrics.end('cancelled', reason)
    playbackRef.current = null
    stopSpeaking(reason)
  }, [])
  useLayoutEffect(() => {
    const scope: SpeakingScope = { key: scopeKey, userId: user.id, dir, sessionMarker }
    scopeRef.current = scope
    return () => {
      if (scopeRef.current === scope) scopeRef.current = null
      releaseTurn('cancelled', 'unknown')
      releasePlayback('unknown')
    }
  }, [scopeKey, user.id, dir, sessionMarker, releaseTurn, releasePlayback])

  function isCurrent(owner: SpeakingTurn) {
    return (
      turnRef.current === owner &&
      scopeRef.current === owner.scope &&
      getStoredToken() === owner.scope.sessionMarker &&
      !owner.controller.signal.aborted
    )
  }
  function claimTurn(
    phase: SpeakingPhase,
    input: TurnOptions['input'] = phase === 'permission' ? 'microphone' : 'system',
  ): SpeakingTurn | null {
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || getStoredToken() !== scope.sessionMarker) return null
    releaseTurn()
    releasePlayback('superseded')
    setSpeaking(false)
    setWordSync(null)
    const owner: SpeakingTurn = {
      metrics: voiceMetrics.startTurn({
        mode: 'speaking',
        direction: scope.dir === 'A' ? 'vi_to_en' : 'en_to_vi',
        input,
      }),
      scope,
      controller: new AbortController(),
      releaseAudio: holdLessonAudio(),
    }
    turnRef.current = owner
    phaseRef.current = phase
    return owner
  }
  function finishTurn(owner: SpeakingTurn) {
    if (isCurrent(owner)) releaseTurn('ok', 'none')
  }
  function isPlaybackCurrent(playback: SpeakingPlayback) {
    return (
      playbackRef.current === playback &&
      scopeRef.current === playback.scope &&
      getStoredToken() === playback.scope.sessionMarker &&
      (!playback.turn || isCurrent(playback.turn))
    )
  }
  async function playOwnedMessage(msg: Message, turn?: SpeakingTurn) {
    if (!msg.speechEn || (turn && (!isCurrent(turn) || mutedRef.current))) return
    const scope = scopeRef.current
    if (!scope || scope.key !== scopeKey || getStoredToken() !== scope.sessionMarker) return
    releasePlayback('superseded')
    const playback: SpeakingPlayback = {
      scope,
      metrics:
        turn?.metrics ??
        voiceMetrics.startTurn({
          mode: 'speaking',
          direction: scope.dir === 'A' ? 'vi_to_en' : 'en_to_vi',
          input: 'replay',
        }),
      ...(turn ? { turn } : {}),
    }
    playbackRef.current = playback
    setSpeaking(true)
    try {
      await speakBilingual(
        assistantSpeech(msg.speechEn, scope.dir === 'A' ? 'en-US' : 'vi-VN'),
        assistantSpeech(msg.feedbackVi ?? '', scope.dir === 'A' ? 'vi-VN' : 'en-US'),
        scope.dir === 'A' ? 'en-US' : 'vi-VN',
        scope.dir === 'A' ? 'vi-VN' : 'en-US',
        undefined,
        getRatePref(),
        (wi) =>
          isPlaybackCurrent(playback) &&
          setWordSync({ msgId: msg.id, field: 'speech', wordIdx: wi }),
        (wi) =>
          isPlaybackCurrent(playback) &&
          setWordSync({ msgId: msg.id, field: 'feedback', wordIdx: wi }),
        undefined,
        playback.metrics,
      )
    } catch (error) {
      playback.metrics.end('error', 'unknown')
      throw error
    } finally {
      if (isPlaybackCurrent(playback)) {
        playbackRef.current = null
        if (!turn) playback.metrics.end('ok')
        setSpeaking(false)
      }
    }
  }
  function toggleMute() {
    mutedRef.current = !mutedRef.current
    setMuted(mutedRef.current)
    releasePlayback('user')
    setSpeaking(false)
  }
  function resetRoom(reason: Reason) {
    releaseTurn('cancelled', reason)
    releasePlayback(reason)
    setSession(null)
    setRecording(false)
    setProcessing(false)
    setTranscript('')
    setPendingConfirm(null)
    setPendingCountdown(0)
    setLoading(false)
    setEvaluating(false)
    setEvaluation(null)
    setSpeaking(false)
    setWordSync(null)
    setError('')
    setTypedInput('')
    setLastIdx(-1)
  }

  function newRoom() {
    resetRoom('user')
  }

  function discardStaleTurn(owner: SpeakingTurn) {
    if (isCurrent(owner)) return false
    // Scope cũ vẫn giữ tài nguyên khi marker đổi trước Auth render. Chỉ dọn đúng owner đó.
    if (turnRef.current === owner) resetRoom('unknown')
    return true
  }

  // Timer thuộc chính lượt thu âm; callback cũ không được xóa timer của lượt mới.
  function startPendingConfirm(text: string, owner: SpeakingTurn) {
    if (discardStaleTurn(owner)) return
    phaseRef.current = 'confirm'
    if (pendingTimerRef.current) clearInterval(pendingTimerRef.current)
    setTranscript('')
    setPendingConfirm(text)
    let remaining = PENDING_CONFIRM_S
    setPendingCountdown(remaining)
    const timer = setInterval(() => {
      if (discardStaleTurn(owner)) {
        clearInterval(timer)
        if (pendingTimerRef.current === timer) pendingTimerRef.current = null
        return
      }
      remaining -= 1
      setPendingCountdown(remaining)
      if (remaining <= 0) {
        clearInterval(timer)
        if (pendingTimerRef.current === timer) pendingTimerRef.current = null
        setPendingConfirm(null)
        void sendUserSpeech(text, false, owner)
      }
    }, 1000)
    pendingTimerRef.current = timer
  }

  function cancelPendingConfirm() {
    releaseTurn('cancelled', 'user')
    setPendingConfirm(null)
    setPendingCountdown(0)
    setTranscript('')
  }

  // Nút "AI phản hồi" — nhờ AI chủ động gợi ý câu hỏi/chủ đề tiếp theo dựa trên
  // câu trả lời gần nhất của nó, không cần học viên tự nói.
  function requestAiFollowUp() {
    if (!session || loading || isThrottled) return
    void sendUserSpeech(
      isA
        ? 'Hãy chủ động gợi ý một câu hỏi hoặc chủ đề tiếp theo để mình tiếp tục hội thoại, dựa trên nội dung bạn vừa trả lời.'
        : 'Please suggest a follow-up question or topic to continue our conversation, based on what you just said.',
      true,
    )
  }

  // Dừng ghi âm server (chính) rồi gửi audio lên nhận diện. Gọi khi người dùng nhấn dừng
  // HOẶC khi quá thời lượng tối đa (recTimerRef).
  async function stopServerRecording(owner = recorderRef.current?.owner) {
    const capture = recorderRef.current
    if (
      !owner ||
      discardStaleTurn(owner) ||
      phaseRef.current !== 'recording' ||
      capture?.owner !== owner
    )
      return
    phaseRef.current = 'stt'
    if (recTimerRef.current) clearTimeout(recTimerRef.current)
    recTimerRef.current = null
    setRecording(false)
    setProcessing(true)
    try {
      const text = await capture.recorder.stop()
      // Receipt đã gửi phải được ghi nhận cho user gốc, kể cả blank/stale owner.
      incrementUsage(owner.scope.userId, 'sttCount')
      if (discardStaleTurn(owner)) return
      setProcessing(false)
      if (text.trim()) startPendingConfirm(text.trim(), owner)
      else {
        owner.metrics.end('error', 'empty')
        setError(isA ? 'Không nghe rõ, thử nói lại nhé.' : "Didn't catch that, try again.")
        finishTurn(owner)
      }
    } catch (e) {
      if (discardStaleTurn(owner)) return
      owner.metrics.end('error', 'unknown')
      setProcessing(false)
      finishTurn(owner)
      if (e instanceof Error && e.message === 'EMPTY_RECORDING') {
        setError(isA ? 'Không nghe rõ, thử nói lại nhé.' : "Didn't catch that, try again.")
        return
      }
      const m = thongDiepLoiThanThien(
        e,
        isA ? 'Lỗi nhận diện giọng nói' : 'STT error',
        isA ? 'vi' : 'en',
      )
      setError(m)
      toast.error(m)
    } finally {
      if (recorderRef.current === capture) recorderRef.current = null
    }
  }

  async function startSession(situation: string, level: Level) {
    if (loadingOwnerRef.current) return
    const usage = getUsage(user.id)
    // Hạn mức là TỔNG lượt AI/ngày (GĐ1) — chặn sớm theo tổng bộ đếm local. Gói Free giữ
    // nguyên cách cũ: để server tự chặn (cổng thật luôn ở packages/core-billing/usage.ts).
    if (
      effectivePlan(user.plan) !== 'free' &&
      hasReachedDailyLimit(usage, effectivePlan(user.plan))
    ) {
      // SetupScreen chỉ đọc prop `error` (banner limitHit chỉ render khi đã có session) —
      // set cả hai để không "bấm mà không có gì xảy ra".
      setLimitHit(true)
      setError(
        isA
          ? 'Bạn đã dùng hết lượt hôm nay. Quay lại vào ngày mai nhé!'
          : "You've used all your sessions today. Come back tomorrow!",
      )
      return
    }
    if (isThrottled) {
      toast.error(
        isA ? `Chờ ${throttleCountdown}s để tiếp tục...` : `Wait ${throttleCountdown}s...`,
      )
      return
    }
    const owner = claimTurn('ai')
    if (!owner) return
    loadingOwnerRef.current = owner
    setLoading(true)
    setError('')
    const targets = practiceWords.length > 0 ? practiceWords : undefined
    const sys = speakingSystemPrompt(
      situationLabel(situation, dir),
      level,
      dir,
      targets,
      onboarding?.ageGroup,
    )
    try {
      const raw = await callClaude([], sys, 1024, 'speaking', undefined, undefined, {
        isCurrent: () => isCurrent(owner),
        metrics: owner.metrics,
      })
      const ai = parseJson<AIResponse>(raw) ?? {
        speech: raw,
        feedback: '',
        corrected: '',
      }
      const msg: Message = newMessage({
        role: 'assistant',
        content: raw,
        speechEn: ai.speech,
        feedbackVi: ai.feedback,
        correctedEn: ai.corrected,
      })
      const s: SpeakingSession = {
        id: crypto.randomUUID(),
        userId: owner.scope.userId,
        situation,
        level,
        messages: [msg],
        createdAt: currentTimeMs(),
        ...(targets ? { targetWords: targets } : {}),
      }
      saveSpeakingSession(s, { syncToCloud: getStoredToken() === owner.scope.sessionMarker })
      incrementUsage(owner.scope.userId, 'speakingCount')
      // Đã rời trang trong lúc chờ AI trả lời — vẫn lưu phiên/lượt dùng ở trên, chỉ
      // bỏ qua các setState (component không còn mount để nhận cập nhật).
      if (discardStaleTurn(owner)) return
      setSession(s)
      setLastIdx(0)
      throttle() // Rate limit sau lần gọi thành công
      // Huy hiệu mới (kỹ năng — ② M2) — phiên MỚI vừa được lưu (getSpeakingSessions tăng 1).
      for (const a of checkNewAchievements(owner.scope.userId))
        toast.success(achievementMessage(a, isA))
      if (!mutedRef.current) await playOwnedMessage({ ...msg, feedbackVi: '' }, owner)
    } catch (e) {
      if (discardStaleTurn(owner)) return
      owner.metrics.end('error', 'unknown')
      const m = thongDiepLoiThanThien(
        e,
        isA ? 'Có lỗi xảy ra' : 'Something went wrong',
        isA ? 'vi' : 'en',
      )
      setError(m)
      toast.error(m)
    } finally {
      if (loadingOwnerRef.current === owner && !discardStaleTurn(owner)) {
        setLoading(false)
        finishTurn(owner)
      }
    }
  }

  async function toggleRecord() {
    const active = turnRef.current
    if (active && discardStaleTurn(active)) return
    if (active && phaseRef.current === 'recording') {
      haptics.stop()
      if (recorderRef.current?.owner === active) {
        await stopServerRecording(active)
        return
      }
      phaseRef.current = 'completing'
      // Giữ callable tới terminal để cleanup sau đó vẫn thắng final result muộn.
      stopRecRef.current?.stop('complete')
      if (isCurrent(active)) setRecording(false)
      return
    }
    // Ref chặn đồng bộ cả khoảng chờ permission, trước khi UI recording đổi.
    if (active || loadingOwnerRef.current || !session || loading || processing || pendingConfirm)
      return
    if (
      effectivePlan(user.plan) !== 'free' &&
      hasReachedDailyLimit(getUsage(user.id), effectivePlan(user.plan))
    ) {
      setLimitHit(true)
      toast.error(
        isA
          ? 'Bạn đã hết lượt nhận diện giọng nói hôm nay. Có thể gõ tay để tiếp tục.'
          : "You've used all speech-recognition turns today. You can type instead.",
      )
      return
    }
    const owner = claimTurn('permission')
    if (!owner) return
    haptics.start()
    setTranscript('')
    setError('')
    if (canRecord) {
      try {
        const recorder = await startRecording(sttLang, {
          signal: owner.controller.signal,
          isCurrent: () => isCurrent(owner),
          metrics: owner.metrics,
        })
        if (discardStaleTurn(owner)) {
          recorder.cancel()
          return
        }
        recorderRef.current = { owner, recorder }
        phaseRef.current = 'recording'
        setRecording(true)
        const timer = setTimeout(() => {
          if (recTimerRef.current !== timer || discardStaleTurn(owner)) return
          recTimerRef.current = null
          void stopServerRecording(owner)
        }, MAX_REC_MS)
        recTimerRef.current = timer
      } catch {
        if (discardStaleTurn(owner)) return
        owner.metrics.end('error', 'unknown')
        finishTurn(owner)
        setError(
          isA
            ? 'Không truy cập được micro. Hãy cho phép quyền micro hoặc gõ tay.'
            : 'Cannot access microphone. Allow mic permission or type instead.',
        )
      }
      return
    }
    phaseRef.current = 'recording'
    owner.metrics.fallback('server_stt_to_browser', 'unsupported')
    setRecording(true)
    try {
      let terminal = false
      const stop = startListening(
        sttLang,
        (result) => {
          if (!discardStaleTurn(owner)) setTranscript(result.transcript)
        },
        (last) => {
          terminal = true
          if (discardStaleTurn(owner)) return
          if (stopRecRef.current?.owner === owner) stopRecRef.current = null
          setRecording(false)
          if (last.trim()) startPendingConfirm(last.trim(), owner)
          else {
            owner.metrics.end('error', 'empty')
            finishTurn(owner)
          }
        },
        (err) => {
          terminal = true
          if (discardStaleTurn(owner)) return
          if (stopRecRef.current?.owner === owner) stopRecRef.current = null
          owner.metrics.end('error', 'unknown')
          setError(sttErrorMessage(err, isA))
          setRecording(false)
          finishTurn(owner)
        },
        { signal: owner.controller.signal, metrics: owner.metrics },
      )
      if (!terminal && !discardStaleTurn(owner)) stopRecRef.current = { owner, stop }
      else stop()
    } catch {
      if (discardStaleTurn(owner)) return
      owner.metrics.end('error', 'media')
      finishTurn(owner)
      setRecording(false)
      setError(sttErrorMessage('audio-capture', isA))
    }
  }

  // isSuggestionRequest: gọi từ nút "AI phản hồi" (gợi ý tiếp) — không ghi vào Sổ lỗi cá
  // nhân vì đây là câu nhắc hệ thống, không phải học viên tự nói.
  async function sendUserSpeech(
    text: string,
    isSuggestionRequest = false,
    captureOwner?: SpeakingTurn,
  ) {
    if (!session || loading || loadingOwnerRef.current) return
    if (captureOwner && discardStaleTurn(captureOwner)) return
    if (isThrottled) {
      toast.error(
        isA ? `Chờ ${throttleCountdown}s để tiếp tục...` : `Wait ${throttleCountdown}s...`,
      )
      if (captureOwner) {
        captureOwner.metrics.end('cancelled', 'unknown')
        finishTurn(captureOwner)
      }
      return
    }
    const usage = getUsage(user.id)
    // Hạn mức là TỔNG lượt AI/ngày (GĐ1) — chặn sớm theo tổng bộ đếm local. Gói Free giữ
    // nguyên cách cũ: để server tự chặn (cổng thật luôn ở packages/core-billing/usage.ts).
    if (
      effectivePlan(user.plan) !== 'free' &&
      hasReachedDailyLimit(usage, effectivePlan(user.plan))
    ) {
      setLimitHit(true)
      if (captureOwner) {
        captureOwner.metrics.end('cancelled', 'unknown')
        finishTurn(captureOwner)
      }
      return
    }
    const owner = captureOwner ?? claimTurn('ai', isSuggestionRequest ? 'system' : 'typed')
    if (!owner || discardStaleTurn(owner)) return
    // Gợi ý tiếp/gõ tay có thể thay lượt đang ghi hoặc đang nhận diện.
    setRecording(false)
    setProcessing(false)
    setPendingConfirm(null)
    setPendingCountdown(0)
    phaseRef.current = 'ai'
    loadingOwnerRef.current = owner
    const userMsg: Message = newMessage({ role: 'user', content: text })
    const updated = { ...session, messages: [...session.messages, userMsg] }
    setSession(updated)
    saveSpeakingSession(updated)
    setTranscript('')
    setLoading(true)
    setError('')
    setLastIdx(updated.messages.length)
    const history = updated.messages.slice(-MAX_AI_HISTORY).map((m) => ({
      role: m.role,
      content: m.role === 'assistant' ? (m.speechEn ?? m.content) : m.content,
    }))
    const sys = speakingSystemPrompt(
      situationLabel(session.situation, dir),
      session.level,
      dir,
      session.targetWords,
      onboarding?.ageGroup,
    )
    const flagged: { notice?: CompanionSafetyNotice } = {}
    try {
      const raw = await callClaude(history, sys, 1024, 'speaking', undefined, undefined, {
        isCurrent: () => isCurrent(owner),
        metrics: owner.metrics,
        onSafety: (n) => {
          flagged.notice = n
          // Đã rời trang hoặc lượt bị thay → hiện ở hộp chung thay vì mất thẻ.
          if (!isCurrent(owner)) publishSafetyNotice(n)
          else setSupport({ sessionId: updated.id, afterId: userMsg.id, notice: n })
        },
      })
      const ai = parseJson<AIResponse>(raw) ?? {
        speech: raw,
        feedback: '',
        corrected: '',
      }
      const aiMsg: Message = newMessage({
        role: 'assistant',
        content: raw,
        speechEn: ai.speech,
        feedbackVi: ai.feedback,
        correctedEn: ai.corrected,
      })
      const final = { ...updated, messages: [...updated.messages, aiMsg] }
      saveSpeakingSession(final, { syncToCloud: getStoredToken() === owner.scope.sessionMarker })
      // Nếu AI có sửa lỗi → thu vào SỔ LỖI CÁ NHÂN (câu sai = câu học viên vừa nói).
      // Lời tâm sự lúc khó khăn không phải câu sai để ôn lại.
      if (
        !isSuggestionRequest &&
        !flagged.notice &&
        (ai.corrected?.trim() || ai.feedback?.trim())
      ) {
        addMistake(owner.scope.userId, {
          wrong: text,
          corrected: ai.corrected ?? '',
          explanation: ai.feedback ?? '',
          source: 'speaking',
          dir: owner.scope.dir,
        })
        scheduleMistakeSync(owner.scope.userId, undefined, {
          sessionMarker: owner.scope.sessionMarker,
        })
      }
      // Lượt trả câu cố định được server hoàn lại nên không đếm ở máy.
      if (flagged.notice?.level !== 'imminent') incrementUsage(owner.scope.userId, 'speakingCount')
      // Đã rời trang trong lúc chờ AI trả lời — vẫn lưu phiên/lượt dùng ở trên, chỉ
      // bỏ qua các setState (component không còn mount để nhận cập nhật).
      if (discardStaleTurn(owner)) return
      setSession(final)
      setLastIdx(final.messages.length - 1)
      throttle() // Rate limit sau lần gọi thành công
      // Có thẻ hỗ trợ thì không tự đọc to, như Bạn Đồng Hành: người bên cạnh có thể nghe thấy.
      if (!flagged.notice && !mutedRef.current && isTTSSupported())
        await playOwnedMessage(aiMsg, owner)
    } catch (e) {
      if (discardStaleTurn(owner)) return
      owner.metrics.end('error', 'unknown')
      const m = thongDiepLoiThanThien(
        e,
        isA ? 'Có lỗi xảy ra' : 'Something went wrong',
        isA ? 'vi' : 'en',
      )
      setError(m)
      // Lỗi đã nằm trong trang; có thẻ hỗ trợ thì thông báo nổi chỉ che mất thẻ.
      if (!flagged.notice) toast.error(m)
    } finally {
      if (loadingOwnerRef.current === owner && !discardStaleTurn(owner)) {
        setLoading(false)
        finishTurn(owner)
      }
    }
  }

  async function playMsg(msg: Message) {
    await playOwnedMessage(msg)
  }

  // Kết thúc & chấm điểm cả phiên — gọi AI 1 lần thêm với prompt chấm điểm sẵn có
  // (speakingFullEvaluationPrompt, có tiêu chí Pronunciation), tính là 1 lượt speaking
  // (không thêm cột giới hạn riêng). Kết quả chỉ hiện tạm, không lưu Supabase.
  async function endAndGrade() {
    if (!session || loading || evaluating || loadingOwnerRef.current) return
    const usage = getUsage(user.id)
    // Hạn mức là TỔNG lượt AI/ngày (GĐ1) — chặn sớm theo tổng bộ đếm local. Gói Free giữ
    // nguyên cách cũ: để server tự chặn (cổng thật luôn ở packages/core-billing/usage.ts).
    if (
      effectivePlan(user.plan) !== 'free' &&
      hasReachedDailyLimit(usage, effectivePlan(user.plan))
    ) {
      setLimitHit(true)
      return
    }
    if (isThrottled) {
      toast.error(
        isA ? `Chờ ${throttleCountdown}s để tiếp tục...` : `Wait ${throttleCountdown}s...`,
      )
      return
    }
    const owner = claimTurn('ai')
    if (!owner) return
    loadingOwnerRef.current = owner
    setRecording(false)
    setProcessing(false)
    setPendingConfirm(null)
    setPendingCountdown(0)
    setEvaluating(true)
    setError('')
    const sys = speakingFullEvaluationPrompt(dir)
    const history = session.messages.map((m) => ({
      role: m.role,
      content: m.role === 'assistant' ? (m.speechEn ?? m.content) : m.content,
    }))
    let flagged = false
    try {
      const raw = await callClaude(history, sys, 2048, 'speaking', 'grade', 'speaking_eval', {
        isCurrent: () => isCurrent(owner),
        metrics: owner.metrics,
        onSafety: (n) => {
          flagged = true
          publishSafetyNotice(n)
        },
      })
      const data = parseJson<EvaluationResult>(raw)
      if (
        !data ||
        !hasNumberFields(data.scores, ['fluency', 'lexical', 'grammar', 'overall']) ||
        !Array.isArray(data.errors) ||
        !Array.isArray(data.strengths) ||
        !Array.isArray(data.suggestions)
      )
        throw new Error(
          isA
            ? 'AI trả về định dạng không đúng. Thử lại.'
            : 'AI returned invalid format. Please try again.',
        )
      incrementUsage(owner.scope.userId, 'speakingCount')
      if (discardStaleTurn(owner)) return
      setEvaluation(data)
      throttle()
    } catch (e) {
      if (discardStaleTurn(owner)) return
      owner.metrics.end('error', 'unknown')
      const m = thongDiepLoiThanThien(
        e,
        isA ? 'Lỗi không xác định' : 'Unknown error',
        isA ? 'vi' : 'en',
      )
      setError(m)
      // Lượt có thẻ hỗ trợ: lời máy chủ đã nằm trong trang, thông báo nổi chỉ che mất thẻ.
      if (!flagged) toast.error(m)
    } finally {
      if (loadingOwnerRef.current === owner && !discardStaleTurn(owner)) {
        setEvaluating(false)
        finishTurn(owner)
      }
    }
  }

  const userTurns = session?.messages.filter((m) => m.role === 'user').length ?? 0

  return (
    // Bàn phím ảo mở → dùng chiều cao vùng nhìn thấy thật thay cho `100dvh`.
    <div
      className={`${keyboardOpen ? '' : 'h-[calc(100dvh-var(--bnav-h))]'} bg-zinc-950 flex flex-col`}
      style={keyboardOpen ? { height: `${viewportHeight}px` } : undefined}
    >
      <Layout
        backTo={duongDanMonTiengAnh()}
        title={!session ? (isA ? 'Luyện nói song ngữ' : 'Bilingual Speaking') : undefined}
        subtitle={
          session
            ? `${situationLabel(session.situation, dir)} · ${
                isA
                  ? LEVELS.find((l) => l.value === session.level)?.labelA
                  : LEVELS.find((l) => l.value === session.level)?.labelB
              }`
            : undefined
        }
      />

      {/* Đích của liên kết "Bỏ qua tới nội dung chính" (WCAG 2.4.1, audit 2026-09-30 M7) — trước
          đây trang không có <main>, người dùng bàn phím phải Tab qua cả thanh bên. */}
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="flex-1 flex flex-col min-h-0 focus:outline-none"
      >
        {!session ? (
          <div className="flex-1 flex flex-col overflow-y-auto">
            {/* Tiêu đề trang — ngay dưới AppHeader, cỡ chữ lớn */}
            <div className="max-w-sm mx-auto w-full px-4 pt-5">
              <h1 tabIndex={-1} className="sr-only focus:outline-none">
                {isA ? 'Luyện nói song ngữ' : 'Bilingual Speaking'}
              </h1>
            </div>
            <SetupScreen
              onStart={startSession}
              loading={loading}
              error={error}
              dir={dir}
              defaultLevel={onboarding?.level}
              practiceWords={practiceWords}
            />
          </div>
        ) : evaluation ? (
          <EvaluationResultView
            evaluation={evaluation}
            onClose={() => setEvaluation(null)}
            dir={dir}
          />
        ) : (
          <>
            {/* Desktop (lg+): hội thoại nói + nút mic bên trái, cột "Sửa lỗi & giải thích" ghim
              bên phải (cuộn riêng) — mobile giữ nguyên 1 cột dọc như cũ (lời sửa vẫn nằm ngay
              dưới từng lượt nói của AI, xem SpeakBubble). Cùng khuôn với Chat.tsx. */}
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:gap-4 max-w-3xl lg:max-w-5xl mx-auto w-full lg:px-4 lg:pt-3 overflow-hidden">
              <div className="flex-1 min-h-0 px-4 py-4 lg:p-0 space-y-3 overflow-y-auto">
                {session.messages.map((m, i) => (
                  <Fragment key={m.id}>
                    <SpeakBubble
                      msg={m}
                      isNew={i >= lastIdx}
                      onPlay={m.role === 'assistant' ? () => playMsg(m) : undefined}
                      wordSync={speaking ? wordSync : null}
                      dir={dir}
                      userId={user.id}
                      isDesktop={isDesktop}
                      userInput={
                        session.messages[i - 1]?.role === 'user'
                          ? session.messages[i - 1]!.content
                          : ''
                      }
                    />
                    {/* Ngay dưới lời đáp cho câu có dấu hiệu khó khăn. */}
                    {support?.sessionId === session.id && i === supportIdx && (
                      <CrisisSupportCard
                        ref={supportIsLatest ? supportRef : null}
                        notice={support.notice}
                      />
                    )}
                  </Fragment>
                ))}
                {loading && <TypingDots />}
                {transcript && (
                  <div className="flex justify-end animate-fade-in">
                    <div className="max-w-[78%] bg-sky-600/20 border border-sky-500/25 text-sky-300 theme-light:text-sky-800 rounded-2xl rounded-br-sm px-4 py-2.5 text-sm italic break-words">
                      {transcript}…
                    </div>
                  </div>
                )}
                {pendingConfirm && (
                  <div className="flex flex-col items-end gap-2 animate-fade-in">
                    <div className="max-w-[78%] bg-sky-600/20 border border-sky-500/25 text-sky-300 theme-light:text-sky-800 rounded-2xl rounded-br-sm px-4 py-2.5 text-sm break-words">
                      {pendingConfirm}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-zinc-400">
                        {isA
                          ? `Tự gửi sau ${pendingCountdown}s...`
                          : `Sending in ${pendingCountdown}s...`}
                      </span>
                      <button
                        onClick={cancelPendingConfirm}
                        className="tap-44 text-xs font-medium text-red-400 theme-light:text-red-900 border border-red-500/30 hover:bg-red-500/10 rounded-full px-3 py-1.5 transition"
                      >
                        {isA ? 'Ghi lại' : 'Re-record'}
                      </button>
                    </div>
                  </div>
                )}
                {error && (
                  <p className="text-center text-xs text-red-400 theme-light:text-red-700 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2">
                    {error}
                  </p>
                )}
                {limitHit && (
                  <div className="text-center text-xs text-amber-400 theme-light:text-amber-800 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3">
                    {isA
                      ? 'Bạn đã dùng hết lượt hôm nay. Quay lại vào ngày mai.'
                      : "You've used all sessions today. Come back tomorrow."}
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {isDesktop && (
                <SpeakFeedbackPanel
                  messages={session.messages}
                  wordSync={speaking ? wordSync : null}
                  dir={dir}
                  userId={user.id}
                />
              )}
            </div>

            <div className="sticky bottom-0 bg-zinc-950/90 backdrop-blur-md border-t border-zinc-800/60 px-4 py-4 pb-safe">
              {/* Cùng bề rộng với khung hội thoại phía trên (max-w-3xl lg:max-w-5xl) — nếu để
                hẹp hơn thì thanh mic bị lệch sang trái ở desktop. */}
              <div className="max-w-3xl lg:max-w-5xl mx-auto">
                {userTurns >= MIN_TURNS_TO_GRADE && (
                  <div className="flex justify-center mb-3">
                    <button
                      onClick={endAndGrade}
                      disabled={loading || evaluating || limitHit || isThrottled}
                      className="tap-44 flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-violet-400 border border-zinc-800/80 hover:border-violet-500/50 rounded-full px-4 py-2 transition hover:bg-zinc-800/50 disabled:opacity-50"
                    >
                      {evaluating ? (
                        <span className="w-3.5 h-3.5 border-2 border-zinc-500/40 border-t-zinc-300 rounded-full animate-spin shrink-0" />
                      ) : (
                        <Award className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {isA ? 'Kết thúc & chấm điểm' : 'End & grade conversation'}
                    </button>
                  </div>
                )}
                {sttSupported ? (
                  <div className="flex flex-col items-center gap-3">
                    <div className="flex items-center justify-between w-full max-w-sm">
                      <button
                        onClick={newRoom}
                        className="tap-44 p-3 text-zinc-400 hover:text-zinc-300 border border-zinc-800/80 hover:border-zinc-700 rounded-xl transition hover:bg-zinc-800/50"
                        title={isA ? 'Phòng mới' : 'New room'}
                        aria-label={isA ? 'Phòng mới' : 'New room'}
                      >
                        <Plus className="w-4 h-4" />
                      </button>

                      <button
                        onClick={toggleRecord}
                        disabled={
                          loading || limitHit || processing || isThrottled || !!pendingConfirm
                        }
                        aria-label={`${
                          recording
                            ? isA
                              ? 'Dừng ghi âm'
                              : 'Stop recording'
                            : isA
                              ? 'Bắt đầu ghi âm'
                              : 'Start recording'
                        }${isThrottled && throttleCountdown > 0 ? ` — ${throttleCountdown}s` : ''}`}
                        className={`relative w-20 h-20 rounded-full flex items-center justify-center transition shadow-xl disabled:opacity-40 active:scale-95 ${
                          recording
                            ? 'bg-red-500 shadow-red-500/40'
                            : 'bg-gradient-to-br from-sky-500 to-cyan-400'
                        }`}
                      >
                        {recording && (
                          <>
                            <span className="absolute inset-0 rounded-full bg-red-400 animate-pulse-ring" />
                            <span className="absolute inset-0 rounded-full bg-red-400 animate-pulse-ring delay-[400ms]" />
                            <span className="absolute inset-0 rounded-full bg-red-400 animate-pulse-ring delay-[800ms]" />
                          </>
                        )}
                        {recording ? (
                          <MicOff className="w-8 h-8 text-white relative z-10" />
                        ) : (
                          <Mic className="w-8 h-8 text-white" />
                        )}
                        {isThrottled && throttleCountdown > 0 && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full text-white font-bold text-lg">
                            {throttleCountdown}s
                          </div>
                        )}
                      </button>

                      <button
                        onClick={toggleMute}
                        aria-label={
                          muted ? (isA ? 'Bật âm thanh' : 'Unmute') : isA ? 'Tắt âm thanh' : 'Mute'
                        }
                        className={`tap-44 p-3 border rounded-xl transition ${
                          muted
                            ? 'text-zinc-400 border-zinc-800/80'
                            : speaking
                              ? 'text-sky-400 theme-light:text-sky-800 border-sky-500/40 bg-sky-500/10'
                              : 'text-zinc-400 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-800/50'
                        }`}
                      >
                        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>

                      <button
                        onClick={requestAiFollowUp}
                        disabled={loading || limitHit || isThrottled || !!pendingConfirm}
                        title={isA ? 'AI phản hồi (gợi ý tiếp)' : 'AI follow-up suggestion'}
                        aria-label={isA ? 'AI phản hồi (gợi ý tiếp)' : 'AI follow-up suggestion'}
                        className="tap-44 p-3 text-zinc-400 hover:text-amber-400 border border-zinc-800/80 hover:border-amber-500/50 rounded-xl transition hover:bg-zinc-800/50 disabled:opacity-40"
                      >
                        <Sparkles className="w-4 h-4" />
                      </button>
                    </div>

                    <p className="text-center text-xs text-zinc-400">
                      {recording
                        ? isA
                          ? '🔴 Đang ghi... nhấn lại để dừng'
                          : '🔴 Recording… tap to stop'
                        : processing
                          ? isA
                            ? '⏳ Đang nhận diện giọng nói...'
                            : '⏳ Transcribing...'
                          : speaking
                            ? isA
                              ? '🔊 AI đang đọc...'
                              : '🔊 AI speaking...'
                            : isA
                              ? 'Nhấn mic để nói tiếng Anh'
                              : 'Tap mic to speak Vietnamese'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <button
                        onClick={newRoom}
                        aria-label={isA ? 'Phòng mới' : 'New room'}
                        className="tap-44 p-3 text-zinc-400 hover:text-zinc-300 border border-zinc-800/80 hover:border-zinc-700 rounded-xl transition shrink-0 hover:bg-zinc-800/50"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <input
                        id="speaking-input"
                        name="input"
                        value={typedInput}
                        onChange={(e) => setTypedInput(e.target.value)}
                        onKeyDown={(e) => {
                          const isMobile = window.matchMedia('(pointer: coarse)').matches
                          if (!isMobile && e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            if (typedInput.trim()) {
                              sendUserSpeech(typedInput.trim())
                              setTypedInput('')
                            }
                          }
                        }}
                        placeholder={
                          isA
                            ? 'Gõ tiếng Anh thay vì nói...'
                            : 'Type Vietnamese instead of speaking...'
                        }
                        disabled={loading || limitHit || isThrottled}
                        inputMode="text"
                        className="flex-1 bg-zinc-900/80 border border-zinc-800/80 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-400 outline-none focus:border-sky-500/60 transition disabled:opacity-50"
                      />
                      <button
                        onClick={() => {
                          if (typedInput.trim()) {
                            sendUserSpeech(typedInput.trim())
                            setTypedInput('')
                          }
                        }}
                        disabled={!typedInput.trim() || loading || limitHit || isThrottled}
                        aria-label={`${isA ? 'Gửi tin nhắn' : 'Send message'}${
                          isThrottled && throttleCountdown > 0 ? ` — ${throttleCountdown}s` : ''
                        }`}
                        className="tap-44 p-3 bg-gradient-to-br from-sky-600 to-cyan-500 disabled:opacity-40 text-white rounded-xl transition shrink-0"
                      >
                        <Send className="w-4 h-4" />
                        {isThrottled && throttleCountdown > 0 && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-xl text-[0.6875rem] font-bold text-white">
                            {throttleCountdown}s
                          </div>
                        )}
                      </button>
                      <button
                        onClick={toggleMute}
                        aria-label={
                          muted ? (isA ? 'Bật âm thanh' : 'Unmute') : isA ? 'Tắt âm thanh' : 'Mute'
                        }
                        className={`tap-44 p-3 border rounded-xl transition shrink-0 ${muted ? 'text-zinc-400 border-zinc-800/80' : 'text-zinc-400 border-zinc-800/80 hover:border-zinc-700'}`}
                      >
                        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                      <button
                        onClick={requestAiFollowUp}
                        disabled={loading || limitHit || isThrottled}
                        title={isA ? 'AI phản hồi (gợi ý tiếp)' : 'AI follow-up suggestion'}
                        aria-label={isA ? 'AI phản hồi (gợi ý tiếp)' : 'AI follow-up suggestion'}
                        className="tap-44 p-3 text-zinc-400 hover:text-amber-400 border border-zinc-800/80 hover:border-amber-500/50 rounded-xl transition shrink-0 disabled:opacity-40"
                      >
                        <Sparkles className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-center text-xs text-zinc-400">
                      {isA ? (
                        <>
                          Trình duyệt không hỗ trợ mic — dùng{' '}
                          <strong className="text-zinc-400">Chrome</strong>
                        </>
                      ) : (
                        <>
                          Browser doesn't support mic — use{' '}
                          <strong className="text-zinc-400">Chrome</strong>
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
