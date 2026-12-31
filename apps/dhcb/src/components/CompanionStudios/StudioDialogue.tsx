import { VoiceField } from '@core/VoiceField'
import { suggestedPortrait, type Portrait } from '../Companion3D/portraitPreference'
import { useRegisterMic } from '../companionMic'
import MessageWindow from './MessageWindow'
import React, { useEffect, useRef } from 'react'
import {
  Send,
  Bot,
  User,
  Shield,
  CheckCircle2,
  XCircle,
  Clock,
  ChevronRight,
  RefreshCw,
  Info,
  Mic,
  MicOff,
  Radio,
  MessageSquare,
  Volume2,
} from 'lucide-react'
import CompanionLiveOrb from '../CompanionVoice/CompanionLiveOrb'
import VoiceWaveformVisualizer from '../CompanionVoice/VoiceWaveformVisualizer'
import ConversationPortrait from '../Companion3D/ConversationPortrait'
import AvatarEmbodimentSelector, { EmbodimentMode } from '../Companion3D/AvatarEmbodimentSelector'
import EdgeAiIndicator from '../EdgeAi/EdgeAiIndicator'
import InteractiveQuestionCard from './InteractiveQuestionCard'
import CrisisSupportCard from './CrisisSupportCard'
import MemoryConsentCard, { type MemoryConsentCardProps } from './MemoryConsentCard'
import ChatProse from './ChatProse'
import type { ProposedAction } from '@dhcb/core-contracts/proposedAction'
import type { ContextPackage } from '@dhcb/core-contracts/contextPackage'
import { ChatMessage, CompanionVoiceState, DOMAIN_OPTIONS, QUICK_PROMPTS } from './studioTypes'
import { buttonClass } from '@core/buttonStyles'
import { revealSupportCard } from '../../lib/revealSupportCard'

// Ánh xạ trạng thái pipeline STT→LLM→TTS sang state hiển thị của CompanionLiveOrb (quả cầu
// hiệu ứng — không phụ thuộc audio "live" nào, chỉ vẽ theo state truyền vào).
function orbStateFor(
  state: CompanionVoiceState,
): 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted' {
  if (state === 'recording') return 'listening'
  if (state === 'transcribing' || state === 'thinking') return 'thinking'
  if (state === 'speaking') return 'speaking'
  return 'idle'
}

/**
 * Thẻ số hỗ trợ ở màn giọng nói. Màn này chỉ hiện lượt mới nhất, không cuộn lên xem lại được, nên thẻ
 * ở lại tới khi có thẻ mới: trong cuộc gọi, tiếng ồn cũng thành một lượt và sẽ cuốn thẻ đi.
 */
function VoiceSupportCard({ messages }: { messages: ChatMessage[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const flagged = messages.filter((m) => m.safety).at(-1)
  const flaggedId = flagged?.id
  useEffect(() => {
    if (flaggedId) revealSupportCard(ref.current)
  }, [flaggedId])
  if (!flagged?.safety) return null
  return (
    // Chừa chỗ cho thanh đầu trang dính ở mép trên.
    <div ref={ref} className="w-full max-w-lg scroll-below-header">
      <CrisisSupportCard notice={flagged.safety} />
    </div>
  )
}

interface StudioDialogueProps {
  loading: boolean
  /** [GĐ3] Nhãn công cụ Bạn Đồng Hành đang chạy (vd "Đang xem tiến độ học…"); không có ⇒ câu chờ mặc định. */
  toolStatus?: string | null
  messages: ChatMessage[]
  input: string
  setInput: (val: string) => void
  selectedDomain: string
  setSelectedDomain: (val: string) => void
  viewMode: 'chat' | 'voice'
  setViewMode: (mode: 'chat' | 'voice') => void
  embodimentMode: EmbodimentMode
  setEmbodimentMode: (mode: EmbodimentMode) => void
  // Chế độ giọng nói — pipeline STT → LLM → TTS: ghi âm xong mới gửi nhận diện, gửi AI, rồi
  // đọc câu trả lời. KHÔNG còn WebSocket "live" (đã bỏ vì không có backend, chỉ là giao diện
  // giả lập trước đây).
  voice: {
    state: CompanionVoiceState
    error: string | null
    requesting: boolean
    supported: boolean
    live?: 'off' | 'starting' | 'listening'
    startLive?: () => void
    stopLive?: () => void
    start: () => void
    stop: () => void
    cancel: () => void
    stopSession: () => void
  }
  handleSend: (customText?: string, viaVoice?: boolean) => Promise<void>
  onQuickPrompt?: (domain: string, text: string) => Promise<void>
  handleConfirmAction: (action: ProposedAction) => Promise<void>
  handleRejectAction: (action: ProposedAction) => Promise<void>
  actionLoadingMap: Record<string, boolean>
  setActiveContext: (pkg: ContextPackage | null) => void
  getDomainLabel: (domainId?: string) => string
  // React 19: useRef(null) trả RefObject<T | null>, nên kiểu prop phải nhận null — ref THẬT
  // SỰ có thể null (trước lần render đầu, sau khi node bị gỡ).
  portrait: Portrait
  onChoose: (value: Portrait) => void
  saveFailed: boolean
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  // [GĐ2a] Ký ức & phiên không lưu — tuỳ chọn để các test/màn cũ không phải truyền.
  memory?: MemoryConsentCardProps
}

export default function StudioDialogue({
  loading,
  toolStatus = null,
  messages,
  input,
  setInput,
  selectedDomain,
  setSelectedDomain,
  viewMode,
  setViewMode,
  embodimentMode,
  setEmbodimentMode,
  voice,
  handleSend,
  onQuickPrompt,
  handleConfirmAction,
  handleRejectAction,
  actionLoadingMap,
  setActiveContext,
  getDomainLabel,
  portrait,
  onChoose,
  saveFailed,
  inputRef,
  memory,
}: StudioDialogueProps) {
  const lastUserMsg = [...messages].reverse().find((m) => m.sender === 'user')
  const lastCompanionMsg = [...messages].reverse().find((m) => m.sender === 'companion')

  const calling = voice.live === 'starting' || voice.live === 'listening'
  const callStatus = voice.live === 'starting' ? 'Đang mở micro…' : 'Mời bạn nói'
  const micState = calling ? 'call' : voice.requesting ? 'requesting' : voice.state
  useRegisterMic({
    state: micState,
    disabled: loading && micState === 'idle',
    run:
      calling && voice.stopLive
        ? voice.stopLive
        : micState === 'idle'
          ? voice.start
          : micState === 'recording'
            ? voice.stop
            : voice.stopSession,
  })
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 pb-[var(--bnav-h)] lg:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex min-w-0 flex-col gap-2 lg:row-span-2">
        <div className="flex justify-center lg:[&_button]:min-w-0 lg:[&_button]:px-1.5">
          <AvatarEmbodimentSelector currentMode={embodimentMode} onModeChange={setEmbodimentMode} />
        </div>

        {embodimentMode === '3d_cyber_avatar' && (
          <ConversationPortrait
            portrait={portrait}
            onChoose={onChoose}
            state={calling && voice.state === 'idle' ? 'recording' : voice.state}
            thinking={loading}
          />
        )}

        {embodimentMode === 'live_orb' && (
          <div className="flex items-center justify-center py-6">
            <CompanionLiveOrb state={orbStateFor(voice.state)} audioLevel={0} />
          </div>
        )}
        <label className="flex min-h-11 items-center justify-between gap-2 text-xs text-content">
          Gợi ý nhân vật
          <select
            className="min-h-11 min-w-0 rounded-xl border border-line-subtle bg-surface-card px-2 text-content"
            aria-label="Gợi ý nhân vật theo giới tính của bạn"
            value=""
            onChange={(e) => {
              if (e.target.value) onChoose(suggestedPortrait(e.target.value))
            }}
          >
            <option value="" disabled>
              Chọn nếu muốn
            </option>
            <option value="female">Tôi là nữ · Chọn {suggestedPortrait('female')}</option>
            <option value="male">Tôi là nam · Chọn {suggestedPortrait('male')}</option>
          </select>
        </label>
        {saveFailed && (
          <p role="status" className="text-xs text-content">
            Không thể lưu trên thiết bị này. Lựa chọn chỉ áp dụng trong phiên hiện tại.
          </p>
        )}
      </div>
      {/* View Mode Switcher (Chat vs Live Voice) */}
      <div className="flex items-center justify-between bg-zinc-900/60 p-1.5 rounded-2xl border border-zinc-800/80 max-[18rem]:flex-wrap">
        <div className="flex items-center gap-1 max-[18rem]:flex-wrap">
          <button
            aria-pressed={viewMode === 'chat'}
            onClick={() => setViewMode('chat')}
            className={`tap-44-touch-y flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              viewMode === 'chat'
                ? 'bg-accent-500 text-black shadow-md shadow-accent-500/20'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Hội thoại văn bản
          </button>
          <button
            aria-pressed={viewMode === 'voice'}
            onClick={() => setViewMode('voice')}
            className={`tap-44-touch-y flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
              viewMode === 'voice'
                ? 'bg-accent-500 text-black shadow-md shadow-accent-500/20'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            Đàm thoại giọng nói
          </button>
        </div>

        {viewMode === 'voice' ? (
          <div className="hidden sm:flex items-center gap-1.5 pr-2 text-xs font-medium">
            <span
              className={`w-2 h-2 rounded-full ${
                calling || voice.state !== 'idle' ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-600'
              }`}
            />
            <span className="text-zinc-300">
              {voice.requesting
                ? 'Chờ micro'
                : voice.state === 'idle'
                  ? calling
                    ? callStatus
                    : 'Sẵn sàng'
                  : voice.state === 'recording'
                    ? 'Đang nghe'
                    : 'Đang xử lý'}
            </span>
          </div>
        ) : (
          <div className="pr-1">
            <EdgeAiIndicator />
          </div>
        )}
      </div>

      {viewMode === 'voice' ? (
        /* Voice Mode Panel — pipeline STT → LLM → TTS: ghi âm → nhận diện → gửi AI → đọc trả lời */
        <div className="flex-1 flex flex-col items-center justify-center py-6 px-4 space-y-6">
          <div className="text-center space-y-1">
            <h3 className="text-lg font-bold text-white tracking-tight">
              Đàm thoại bằng giọng nói
            </h3>
            <p className="text-xs text-zinc-400 max-w-md">
              {calling
                ? 'Dùng tai nghe để tránh vọng. Bạn có thể nói ngắt lời khi đang nghe trả lời.'
                : 'Khi gọi, mỗi đoạn nói sẽ tự gửi và tính theo lượt sử dụng. Bạn cũng có thể nhấn micro để gửi từng câu.'}
            </p>
          </div>

          {!calling && !voice.supported && (
            <div className="text-amber-400 theme-light:text-amber-800 text-xs bg-amber-500/10 border border-amber-500/25 rounded-2xl px-4 py-3 text-center max-w-sm">
              Trình duyệt không hỗ trợ ghi âm. Dùng <strong>Chrome</strong> hoặc{' '}
              <strong>Edge</strong>, hoặc chuyển sang Hội thoại văn bản.
            </div>
          )}

          {embodimentMode === 'minimal' && (
            <CompanionLiveOrb state={orbStateFor(voice.state)} audioLevel={0} className="my-2" />
          )}

          <VoiceWaveformVisualizer
            audioLevel={0.5}
            active={voice.state === 'recording'}
            className="w-48"
          />

          <div className="w-full max-w-lg bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between text-xs pb-2 border-b border-zinc-800">
              <span className="text-zinc-400 font-medium">Trạng thái Companion:</span>
              <span
                role="status"
                className="font-semibold text-accent-400 theme-light:text-accent-800 bg-accent-500/10 px-2 py-0.5 rounded-full"
              >
                {voice.requesting
                  ? 'Đang chờ quyền micro…'
                  : voice.state === 'recording'
                    ? 'Đang nghe bạn...'
                    : voice.state === 'transcribing'
                      ? 'Đang nhận diện giọng nói...'
                      : voice.state === 'thinking'
                        ? 'Đang suy nghĩ...'
                        : voice.state === 'speaking'
                          ? 'Đang trả lời...'
                          : calling
                            ? callStatus
                            : 'Chưa kích hoạt'}
              </span>
            </div>

            <MessageWindow voice sentId={lastUserMsg?.id}>
              {lastUserMsg && (
                <div className="text-sky-300 theme-light:text-sky-800">
                  <span className="font-semibold text-zinc-400 mr-1.5">Bạn:</span>
                  {lastUserMsg.text}
                </div>
              )}
              {lastCompanionMsg && (
                <div className="text-zinc-200">
                  <span className="font-semibold text-accent-400 theme-light:text-accent-800 mr-1.5">
                    Đồng Hành:
                  </span>
                  {lastCompanionMsg.text}
                </div>
              )}
              {!lastUserMsg && !lastCompanionMsg && (
                <p className="text-zinc-400 italic text-center py-2">
                  {calling ? 'Lời thoại sẽ hiện ở đây.' : 'Chọn gọi trực tiếp hoặc nhấn để nói.'}
                </p>
              )}
            </MessageWindow>
            {voice.error && (
              <p className="text-rose-400 theme-light:text-rose-800 text-center py-1">
                {voice.error}
              </p>
            )}
          </div>

          <VoiceSupportCard messages={messages} />

          <div className="flex flex-wrap justify-center items-center gap-3 pt-2">
            {calling ? (
              <button
                type="button"
                onClick={voice.stopLive}
                className={buttonClass({ size: 'lg' })}
              >
                <MicOff aria-hidden="true" className="h-5 w-5" />
                Gác máy
              </button>
            ) : voice.requesting ? (
              <button type="button" onClick={voice.cancel} className={buttonClass()}>
                Huỷ chờ micro
              </button>
            ) : voice.state === 'idle' ? (
              <>
                {voice.startLive && (
                  <button
                    type="button"
                    onClick={voice.startLive}
                    disabled={loading}
                    className={buttonClass({ size: 'lg' })}
                  >
                    <Mic aria-hidden="true" className="h-5 w-5" />
                    Gọi trực tiếp
                  </button>
                )}
                <button
                  onClick={voice.start}
                  disabled={!voice.supported || loading}
                  className={buttonClass({ size: 'lg' })}
                >
                  <Mic className="w-5 h-5" />
                  Nhấn để nói
                </button>
              </>
            ) : voice.state === 'recording' ? (
              <>
                <button
                  onClick={voice.cancel}
                  className={buttonClass({ variant: 'outline', size: 'sm', className: 'tap-44' })}
                >
                  Huỷ
                </button>
                <button
                  onClick={voice.stop}
                  className={buttonClass({
                    variant: 'danger',
                    className: 'animate-pulse motion-reduce:animate-none',
                  })}
                >
                  <MicOff className="w-4 h-4" />
                  Dừng ghi âm
                </button>
              </>
            ) : (
              <button
                onClick={voice.stopSession}
                className={buttonClass({ variant: 'outline', size: 'sm', className: 'tap-44' })}
              >
                <Volume2 className="w-4 h-4 text-amber-400 theme-light:text-amber-800" />
                {voice.state === 'thinking' ? 'Tắt đọc, vẫn nhận văn bản' : 'Dừng'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex h-[clamp(24rem,calc(100dvh-26rem),34rem)] lg:h-[clamp(28rem,64dvh,40rem)] min-h-0 flex-none flex-col">
          {/* Domain Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-2 scrollbar-none border-b border-zinc-800/60 shrink-0">
            <span className="text-xs text-zinc-400 font-semibold whitespace-nowrap pl-1">
              Lĩnh vực:
            </span>
            {DOMAIN_OPTIONS.map((d) => {
              const Icon = d.icon
              const isSelected = selectedDomain === d.id
              return (
                <button
                  key={d.id}
                  onClick={() => setSelectedDomain(d.id)}
                  className={`tap-44-y flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition duration-200 shrink-0 ${
                    isSelected
                      ? 'bg-accent-500 text-black shadow-md shadow-accent-500/25 ring-1 ring-accent-400/40 scale-105'
                      : 'bg-zinc-900/90 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 border border-zinc-800/80'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {d.label}
                </button>
              )
            })}
          </div>

          <MessageWindow sentId={lastUserMsg?.id} supportLatest={!!messages.at(-1)?.safety}>
            {messages.map((msg) => {
              const isBot = msg.sender === 'companion'
              return (
                <div
                  key={msg.id}
                  className={`flex gap-3.5 ${isBot ? 'justify-start' : 'justify-end'} animate-fade-in`}
                >
                  {isBot && (
                    <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-accent-600 via-accent-500 to-accent-400 flex items-center justify-center shrink-0 shadow-md mt-1 ring-1 ring-accent-400/30">
                      <Bot className="w-4.5 h-4.5 text-white" />
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] sm:max-w-[78%] rounded-3xl p-5 shadow-sm transition ${
                      isBot
                        ? 'bg-zinc-900/90 border border-zinc-800/80 text-zinc-200'
                        : 'bg-accent-500 text-[#09090b] shadow-md'
                    }`}
                  >
                    {isBot && (msg.domain || msg.intent) && (
                      <div className="flex flex-wrap items-center gap-2 mb-3 pb-2.5 border-b border-zinc-800/70 text-[0.6875rem]">
                        {msg.domain && (
                          <span className="px-2.5 py-0.5 rounded-full bg-accent-500/15 text-accent-300 theme-light:text-accent-900 border border-accent-500/25 font-semibold">
                            {getDomainLabel(msg.domain)}
                          </span>
                        )}
                        {msg.intent && (
                          <span className="text-zinc-400">
                            Ý định: <code className="text-zinc-300 font-mono">{msg.intent}</code>
                          </span>
                        )}
                        {msg.contextPackage && (
                          <button
                            onClick={() => setActiveContext(msg.contextPackage || null)}
                            className="ml-auto flex items-center gap-1 text-zinc-400 hover:text-accent-300 transition text-[0.6875rem]"
                          >
                            <Info className="w-3.5 h-3.5" />
                            <span>
                              {msg.contextPackage.tokenUsed}/{msg.contextPackage.tokenBudget} tokens
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* [S03-3] CHỈ lượt của Companion đi qua bộ đọc markdown. Lượt của người
                        dùng giữ nguyên `whitespace-pre-wrap`, có chủ đích: (1) người dùng gõ
                        chữ thường chứ không viết markdown, nên diễn giải dấu sao của họ là
                        SỬA lời họ vừa nói; (2) bong bóng người dùng có nền gradient sáng, các
                        lớp màu `text-zinc-*` của ChatProse không đạt tương phản trên nền đó. */}
                    {isBot ? (
                      <ChatProse text={msg.text} />
                    ) : (
                      <div className="text-sm sm:text-[0.9375rem] leading-relaxed whitespace-pre-wrap">
                        {msg.text}
                      </div>
                    )}

                    {/* Thẻ hỗ trợ khủng hoảng — server quyết định, hiện ngay dưới lời AI */}
                    {isBot && msg.safety && <CrisisSupportCard notice={msg.safety} />}

                    {/* Câu hỏi tick chọn — trả lời bằng cách bấm thay vì gõ tay */}
                    {isBot && msg.interactiveQuestions && msg.interactiveQuestions.length > 0 && (
                      <InteractiveQuestionCard
                        questions={msg.interactiveQuestions}
                        onSubmit={(answerText) => void handleSend(answerText)}
                        disabled={loading}
                      />
                    )}

                    {/* Proposed Actions Section */}
                    {isBot && msg.proposedActions && msg.proposedActions.length > 0 && (
                      <div className="mt-4 pt-3.5 border-t border-zinc-800/80 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-200 mb-1.5">
                          <Shield className="w-4 h-4 text-accent-400 theme-light:text-accent-800" />
                          Tác vụ đề xuất ({msg.proposedActions.length}):
                        </div>

                        {msg.proposedActions.map((action) => {
                          const isActionLoading = actionLoadingMap[action.id] || false
                          const isPending = action.status === 'pending'
                          const isCommitted =
                            action.status === 'committed' || action.status === 'confirmed'
                          const isRejected = action.status === 'rejected'

                          return (
                            <div
                              key={action.id}
                              className="bg-zinc-950/80 border border-zinc-800/90 rounded-2xl p-3.5 text-xs flex flex-col gap-2.5 shadow-inner"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <span className="font-semibold text-zinc-100 text-[0.8125rem]">
                                    {action.action}
                                  </span>
                                  <div className="text-[0.6875rem] text-zinc-400 mt-1">
                                    Lĩnh vực:{' '}
                                    <span className="text-zinc-200 font-medium">
                                      {action.targetDomain}
                                    </span>{' '}
                                    · Mức rủi ro:{' '}
                                    <span
                                      className={`font-semibold ${
                                        action.riskLevel === 'low'
                                          ? 'text-emerald-400 theme-light:text-emerald-800'
                                          : action.riskLevel === 'medium'
                                            ? 'text-amber-400 theme-light:text-amber-800'
                                            : 'text-rose-400 theme-light:text-rose-800'
                                      }`}
                                    >
                                      {action.riskLevel}
                                    </span>
                                  </div>
                                </div>

                                {isCommitted && (
                                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 theme-light:text-emerald-800 font-semibold shrink-0 border border-emerald-500/25">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Đã thực thi
                                  </span>
                                )}
                                {isRejected && (
                                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 theme-light:text-rose-800 font-semibold shrink-0 border border-rose-500/25">
                                    <XCircle className="w-3.5 h-3.5" /> Đã từ chối
                                  </span>
                                )}
                                {isPending && (
                                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 theme-light:text-amber-800 font-semibold shrink-0 border border-amber-500/25">
                                    <Clock className="w-3.5 h-3.5" /> Chờ duyệt
                                  </span>
                                )}
                              </div>

                              {isPending && (
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    onClick={() => handleConfirmAction(action)}
                                    disabled={isActionLoading}
                                    className={buttonClass({
                                      variant: 'primary',
                                      className: 'flex-1',
                                    })}
                                  >
                                    {isActionLoading ? (
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="w-4 h-4" />
                                    )}
                                    Xác nhận
                                  </button>
                                  <button
                                    onClick={() => handleRejectAction(action)}
                                    disabled={isActionLoading}
                                    className={buttonClass({
                                      variant: 'outline',
                                      className: 'flex-1',
                                    })}
                                  >
                                    <XCircle className="w-4 h-4" />
                                    Từ chối
                                  </button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    <div
                      className={`text-[0.6875rem] text-right mt-2 ${
                        isBot ? 'text-zinc-400' : 'text-[#09090b]/80'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>

                  {!isBot && (
                    <div className="w-9 h-9 rounded-2xl bg-zinc-800 border border-zinc-700/80 flex items-center justify-center shrink-0 mt-1 shadow-sm">
                      <User className="w-4.5 h-4.5 text-zinc-300" />
                    </div>
                  )}
                </div>
              )
            })}

            {loading && (
              <div className="flex gap-3.5 justify-start animate-fade-in">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-accent-600 to-accent-400 flex items-center justify-center shrink-0 shadow-md">
                  <Bot className="w-4.5 h-4.5 text-white" />
                </div>
                <div
                  role="status"
                  aria-live="polite"
                  className="bg-zinc-900 border border-zinc-800/80 rounded-3xl px-5 py-3.5 text-zinc-300 text-sm flex items-center gap-2.5 shadow-sm"
                >
                  <RefreshCw
                    aria-hidden="true"
                    className="w-4 h-4 animate-spin text-accent-400 theme-light:text-accent-800"
                  />
                  {toolStatus ?? 'Đang suy nghĩ & tra cứu ngữ cảnh đa miền...'}
                </div>
              </div>
            )}

            {/* Gợi ý nhanh — nằm TRONG khung chat, ngay dưới lời chào, thay vì dưới ô nhập
                (audit UI/UX 2026-09-22 P0-2). */}
            {messages.length <= 3 && (
              <div className="grid grid-cols-2 gap-2 sm:gap-2.5 my-2">
                {QUICK_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      if (onQuickPrompt) {
                        void onQuickPrompt(prompt.domain, prompt.text)
                      } else {
                        setSelectedDomain(prompt.domain)
                        void handleSend(prompt.text)
                      }
                    }}
                    className="tap-44-y text-left p-3 rounded-2xl bg-zinc-900/70 hover:bg-zinc-850 border border-zinc-800/80 hover:border-accent-500/50 text-xs font-medium text-zinc-300 hover:text-white transition duration-200 flex items-center justify-between group shadow-sm active:scale-98"
                  >
                    <span>{prompt.label}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-accent-400 group-hover:translate-x-0.5 transition" />
                  </button>
                ))}
              </div>
            )}
          </MessageWindow>
          <div className="shrink-0 bg-zinc-950 pt-2">
            {(micState !== 'idle' || voice.error) && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 py-1 text-xs text-content"
              >
                {voice.error ||
                  (micState === 'requesting'
                    ? 'Đang chờ quyền micro…'
                    : micState === 'recording'
                      ? 'Đang nghe… Nhấn Gửi để gửi bản ghi.'
                      : micState === 'transcribing'
                        ? 'Đang nhận diện giọng nói…'
                        : micState === 'thinking'
                          ? 'Đang suy nghĩ…'
                          : 'Đang đọc câu trả lời…')}
                {micState !== 'idle' && (
                  <button
                    type="button"
                    className="tap-44 shrink-0 rounded-lg bg-surface-card px-3"
                    onClick={voice.stopSession}
                  >
                    {micState === 'speaking'
                      ? 'Dừng đọc'
                      : micState === 'thinking'
                        ? 'Tắt đọc'
                        : 'Huỷ'}
                  </button>
                )}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSend()
              }}
              className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-2xl p-2 focus-within:border-accent-500/80 transition shadow-lg shadow-black/20"
            >
              <VoiceField
                group="D2"
                area
                busy={micState !== 'idle'}
                ref={inputRef}
                value={input}
                onText={setInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    handleSend()
                  }
                }}
                // [audit 2026-09-30 minor 14] Bỏ gợi ý Enter dài trên mobile.
                placeholder="Nhắn tin cho Bạn Đồng Hành AI…"
                aria-label="Nhắn tin cho Bạn Đồng Hành AI"
                enterKeyHint="send"
                rows={1}
                className="tap-44-y flex-1 bg-transparent px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-400 resize-none outline-none max-h-32"
              />

              <button
                type="submit"
                disabled={!input.trim() || loading}
                // Nút chỉ có icon → phải có tên cho trình đọc màn hình (axe: button-name).
                aria-label="Gửi tin nhắn"
                className={`w-11 h-11 rounded-xl transition flex items-center justify-center shrink-0 ${
                  input.trim() && !loading
                    ? 'bg-accent-500 hover:bg-accent-400 text-black shadow-md'
                    : 'bg-zinc-800 text-zinc-400 cursor-not-allowed'
                }`}
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
            {/* [GĐ2a] Thanh ký ức + phiên không lưu nằm DƯỚI ô nhập, trong khung chat cao cố định —
                lấy chỗ từ vùng cuộn, không đẩy hàng gợi ý nhanh khỏi màn đầu 1440×900. */}
            {memory && <MemoryConsentCard {...memory} />}
          </div>
        </div>
      )}
    </div>
  )
}
