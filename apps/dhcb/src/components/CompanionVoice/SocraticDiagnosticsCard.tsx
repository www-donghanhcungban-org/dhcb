import { VoiceField } from '@core/VoiceField'
import { useState } from 'react'
import {
  HelpCircle,
  Sparkles,
  Send,
  CheckCircle2,
  Award,
  ArrowRight,
  RotateCcw,
} from 'lucide-react'
import {
  MentalModelMisconceptionSchema,
  type CognitiveBreakthroughRecord,
} from '@dhcb/core-contracts/socraticDiagnostics'
import { buttonClass } from '@core/buttonStyles'
import { thongDiepLoiThanThien } from '../../lib/friendlyError'
import { isSessionGone, practiceErrorFromResponse } from '../../lib/practiceSessionError'
import PracticeSessionAlert from './PracticeSessionAlert'
import LoadError from '../LoadError'
import { useCatalogList } from '../../lib/useCatalogList'

export default function SocraticDiagnosticsCard() {
  // Danh sách chủ đề: trạng thái tải/lỗi/rỗng tách bạch, kiểm Zod (trước đây lỗi tải chỉ
  // `console.error` nên thân thẻ trống trơn — cùng khuôn Holodeck, changelog 0538).
  const { state: catalog, retry: retryCatalog } = useCatalogList(
    '/api/socratic-diagnostics',
    'misconceptions',
    MentalModelMisconceptionSchema,
  )
  const misconceptions = catalog.status === 'ready' ? catalog.items : []
  const [selectedId, setSelectedId] = useState<string>('present_perfect_past_confusion')
  const [activeSession, setActiveSession] = useState<CognitiveBreakthroughRecord | null>(null)
  const [learnerAnswer, setLearnerAnswer] = useState<string>('')
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  // Trước changelog 0538 lỗi bắt đầu/gửi phản tư chỉ `console.error` — người học bấm "Gửi" mà
  // không thấy gì. Nay lỗi hiện lên thẻ; phiên hết hạn/không còn thì khoá ô nhập + "Bắt đầu lại".
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sessionGone, setSessionGone] = useState<boolean>(false)

  const showError = (err: unknown, fallback: string) => {
    if (isSessionGone(err)) setSessionGone(true)
    setErrorMsg(thongDiepLoiThanThien(err, fallback))
  }

  const currentTopic =
    misconceptions.find((m) => m.id === (activeSession?.misconceptionId || selectedId)) ||
    misconceptions[0]

  const handleStartSession = async (misconceptionId: string) => {
    setIsSubmitting(true)
    setErrorMsg(null)
    try {
      const res = await fetch('/api/socratic-diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start', misconceptionId }),
      })
      if (!res.ok) throw await practiceErrorFromResponse(res, 'Không thể bắt đầu chủ đề')
      const data = await res.json()
      setActiveSession(data.session)
      setSessionGone(false)
    } catch (err) {
      showError(err, 'Lỗi bắt đầu phiên Socratic')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeSession || !learnerAnswer.trim() || isSubmitting) return

    const answer = learnerAnswer.trim()
    setLearnerAnswer('')
    setIsSubmitting(true)
    setErrorMsg(null)

    try {
      const res = await fetch('/api/socratic-diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reflect',
          sessionId: activeSession.id,
          answer,
        }),
      })
      if (!res.ok) throw await practiceErrorFromResponse(res, 'Lỗi gửi phản tư')
      const data = await res.json()
      setActiveSession(data.updatedRecord)
    } catch (err) {
      // Trả lại câu vừa gõ để người học không mất bài.
      setLearnerAnswer(answer)
      showError(err, 'Lỗi gửi phản tư')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="bg-surface-card border border-violet-500/30 rounded-2xl p-5 shadow-2xl backdrop-blur-xl relative overflow-hidden transition duration-300">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 sm:items-center pb-4 border-b border-line-subtle">
        <div className="flex min-w-0 items-center gap-3">
          <div className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-tr from-violet-600 to-purple-500 flex items-center justify-center shadow-lg">
            <HelpCircle className="w-5 h-5 text-[#fff]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-base font-bold text-white tracking-wide">
                Socratic Cognitive Diagnostic Engine
              </h3>
              <span className="text-[0.6875rem] px-2 py-0.5 font-bold uppercase rounded-full bg-violet-500/20 text-violet-200 theme-light:text-violet-900 border border-violet-500/30">
                Mental Model Debugger
              </span>
            </div>
            <p className="text-xs text-content-secondary">
              Chẩn đoán khuyết điểm nhận thức gốc rễ & dẫn dắt tư duy Socratic tự thấu suốt
            </p>
          </div>
        </div>

        {activeSession && (
          <button
            onClick={() => {
              setActiveSession(null)
              setSessionGone(false)
              setErrorMsg(null)
            }}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-content-secondary hover:text-content hover:bg-surface-raised rounded-lg transition-colors"
            title="Đổi chủ đề"
            aria-label="Đổi chủ đề"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </div>

      {errorMsg && (
        <PracticeSessionAlert
          message={errorMsg}
          restarting={isSubmitting}
          onRestart={
            sessionGone && activeSession
              ? () => void handleStartSession(activeSession.misconceptionId)
              : undefined
          }
        />
      )}

      {!activeSession && catalog.status === 'loading' && (
        <p role="status" className="mt-4 text-xs text-content-secondary">
          Đang tải chủ đề…
        </p>
      )}
      {!activeSession && catalog.status === 'error' && (
        <div className="mt-4">
          <LoadError
            message={catalog.message}
            hint="Tiến độ học của bạn không bị ảnh hưởng — chỉ danh sách chủ đề chưa tải được."
            onRetry={retryCatalog}
          />
        </div>
      )}
      {!activeSession && catalog.status === 'ready' && misconceptions.length === 0 && (
        <p className="mt-4 text-xs text-content-secondary">
          Chưa có chủ đề chẩn đoán nào. Hãy quay lại sau.
        </p>
      )}

      {/* State 1: Select Diagnostic Topic */}
      {!activeSession && misconceptions.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {misconceptions.map((m) => {
              const isSelected = m.id === selectedId
              return (
                // Thẻ chọn chủ đề LÀ nút bấm thật (audit 2026-09-05, F1): trước đây là <div
                // onClick> nên bàn phím và trình đọc màn hình không dùng được.
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(m.id)}
                  className={`w-full text-left p-4 rounded-xl cursor-pointer border transition duration-200 ${
                    isSelected
                      ? 'bg-violet-950/40 theme-light:bg-violet-100 border-violet-500 shadow-lg shadow-violet-500/10'
                      : 'bg-surface-raised border-line-subtle hover:border-line-strong'
                  }`}
                >
                  <div className="text-[0.6875rem] font-semibold uppercase px-2 py-0.5 rounded bg-violet-500/20 text-violet-200 theme-light:text-violet-900 w-fit mb-2">
                    {m.domain.replace(/_/g, ' ')}
                  </div>
                  <h4
                    className={`text-sm font-semibold mb-1.5 ${isSelected ? 'text-[#fff] theme-light:text-violet-950' : 'text-white'}`}
                  >
                    {m.title}
                  </h4>
                  <div className="text-xs text-red-300 theme-light:text-red-900 font-mono bg-red-950/30 theme-light:bg-red-100 p-1.5 rounded border border-red-500/20 mb-2">
                    ❌ &ldquo;{m.surfaceErrorPattern}&rdquo;
                  </div>
                  <p className="text-xs text-content-secondary line-clamp-2">
                    {m.rootCauseAnalysis}
                  </p>
                </button>
              )
            })}
          </div>

          {currentTopic && (
            <div className="p-4 rounded-xl bg-surface-raised border border-line-strong mt-4 space-y-3">
              <div className="text-xs font-semibold text-content">
                🔍 Phân tích căn nguyên nhận thức:
              </div>
              <p className="text-xs text-content-secondary leading-relaxed">
                {currentTopic.rootCauseAnalysis}
              </p>

              <button
                onClick={() => handleStartSession(currentTopic.id)}
                disabled={isSubmitting}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-[#fff] font-semibold text-sm shadow-lg flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>Bắt đầu đối thoại dẫn dắt Socratic</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* State 2: Active Socratic Inquiry Session */}
      {activeSession && (
        <div className="mt-4 space-y-4">
          {/* Vùng cuộn nhận focus bàn phím (WCAG 2.1.1) — cùng khuôn Holodeck, changelog 0544. */}
          <div
            role="region"
            aria-label="Diễn biến đối thoại Socratic"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- vùng cuộn cần Tab tới được
            tabIndex={0}
            className="max-h-72 overflow-y-auto space-y-3 p-3.5 rounded-xl bg-surface-raised border border-line-subtle"
          >
            {activeSession.turns.map((turn, idx) => (
              <div key={idx} className="space-y-2">
                {/* Socratic Question */}
                <div className="p-3 rounded-xl bg-violet-950/40 theme-light:bg-violet-100 border border-violet-500/30 text-xs text-violet-100 theme-light:text-violet-950 flex items-start gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-violet-500/20 text-violet-200 theme-light:text-violet-900 text-[0.6875rem] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    Q{idx + 1}
                  </div>
                  <div>
                    <div className="font-semibold text-violet-300 theme-light:text-violet-900 mb-0.5">
                      Câu hỏi dẫn dắt:
                    </div>
                    <div>{turn.question}</div>
                  </div>
                </div>

                {/* Learner Answer if submitted */}
                {turn.learnerAnswer && (
                  <div className="p-3 rounded-xl bg-surface-raised border border-line-strong text-xs text-content ml-6 flex items-start gap-2">
                    <span className="font-bold text-emerald-300 theme-light:text-emerald-900">
                      Bạn:{' '}
                    </span>
                    <div>{turn.learnerAnswer}</div>
                  </div>
                )}

                {/* Companion Feedback */}
                {turn.learnerAnswer && (
                  <div
                    className={`p-2.5 rounded-lg text-xs ml-6 flex items-start gap-2 ${
                      turn.conceptUnderstood
                        ? 'bg-emerald-950/30 theme-light:bg-emerald-100 border border-emerald-500/30 text-emerald-200 theme-light:text-emerald-900'
                        : 'bg-amber-950/30 theme-light:bg-amber-100 border border-amber-500/30 text-amber-200 theme-light:text-amber-900'
                    }`}
                  >
                    {turn.conceptUnderstood ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 theme-light:text-emerald-900 shrink-0 mt-0.5" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-400 theme-light:text-amber-900 shrink-0 mt-0.5" />
                    )}
                    <div>{turn.companionFeedback}</div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Breakthrough achieved banner */}
          {activeSession.status === 'breakthrough_achieved' && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-950/60 to-teal-950/60 theme-light:from-emerald-100 theme-light:to-teal-100 border border-emerald-500/40 text-center space-y-2 animate-fadeIn">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 theme-light:text-emerald-900 mx-auto flex items-center justify-center">
                <Award className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-emerald-300 theme-light:text-emerald-900">
                Đột phá nhận thức đạt được!
              </h4>
              <p className="text-xs text-content-secondary max-w-lg mx-auto">
                {activeSession.breakthroughSummary}
              </p>
            </div>
          )}

          {/* Answer Input Form */}
          {/* Màn hẹp: ô nhập một hàng, nút xuống hàng dưới (ảnh Tầng 8b 0538: nút tràn khỏi thẻ ở 390px). */}
          {activeSession.status === 'in_progress' && !sessionGone && (
            <form onSubmit={handleSubmitAnswer} className="flex flex-wrap gap-2">
              <VoiceField
                group="D6"
                scope={activeSession?.id ?? selectedId}
                type="text"
                value={learnerAnswer}
                onText={setLearnerAnswer}
                placeholder="Nhập câu trả lời / suy ngẫm của bạn..."
                disabled={isSubmitting}
                className="min-w-0 basis-full sm:basis-0 flex-1 px-4 py-2.5 rounded-xl bg-surface-raised border border-line-strong text-xs text-white placeholder:text-content-muted focus:outline-none focus:border-violet-500 transition-colors"
              />
              <button
                type="submit"
                disabled={!learnerAnswer.trim() || isSubmitting}
                className={buttonClass({ variant: 'primary' })}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Gửi phản tư</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
