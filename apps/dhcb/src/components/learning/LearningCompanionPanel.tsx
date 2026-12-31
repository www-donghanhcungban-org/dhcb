import { VoiceField } from '@core/VoiceField'
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { sendCompanionMessageStream, type CompanionResponse } from '../../lib/companionApi'
import { learningHintMessage, type LearningActivity } from '../../lib/learningCompanion'
import { readPreference, writePreference } from '../Companion3D/portraitPreference'
import ConversationPortrait from '../Companion3D/ConversationPortrait'
import { assistantSpeech } from '../../lib/assistantSpeech'
import { isLessonAudioBusy, startScopedSpeech } from '../../lib/tts'
import { voiceMetrics } from '../../lib/voiceMetricsLocal'
import ChatProse from '../CompanionStudios/ChatProse'
import CrisisSupportCard from '../CompanionStudios/CrisisSupportCard'
import { revealSupportCard } from '../../lib/revealSupportCard'
import { publishSafetyNotice } from '../../lib/safetyNotice'
import { thongDiepLoiThanThien } from '../../lib/friendlyError'

export default function LearningCompanionPanel({
  activity,
  userId,
  gender,
}: {
  activity: LearningActivity
  userId: string
  gender: unknown
}) {
  const [preference, setPreference] = useState(() => readPreference(userId, gender, false))
  const [question, setQuestion] = useState('')
  const [reply, setReply] = useState<Pick<CompanionResponse, 'reply' | 'safety'> | null>(null)
  // Thẻ số hỗ trợ sống riêng với lời đáp: gửi lại, lỗi hay lời đáp thường kế tiếp không gỡ nó.
  const [support, setSupport] = useState<CompanionResponse['safety'] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [audioNotice, setAudioNotice] = useState('')
  const speech = useRef<(() => void) | null>(null)
  const canRead = [
    'Hội thoại',
    'Luyện nói',
    'Luyện nghe',
    'Luyện viết',
    'Bài học STEM',
    'Lập trình',
    'Ôn tập',
  ].includes(activity[0])
  const request = useRef<AbortController | null>(null)
  const replyBox = useRef<HTMLElement>(null)
  const supportRef = useRef<HTMLElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    // Lỗi đứng ngay trên thẻ: cuộn tới lỗi thì thấy cả hai.
    if (error) revealSupportCard(errorRef.current)
    else if (reply?.safety) revealSupportCard(supportRef.current)
    else if (reply) replyBox.current?.scrollIntoView({ block: 'nearest' })
  }, [reply, error])

  useLayoutEffect(
    () => () => {
      request.current?.abort()
      request.current = null
      speech.current?.()
      speech.current = null
    },
    [],
  )

  function stopReading() {
    speech.current?.()
    speech.current = null
    setPlaying(false)
  }

  function readReply() {
    if (!canRead || speech.current || !reply || reply.safety) return
    const text = assistantSpeech(reply.reply)
    if (!text) return
    if (isLessonAudioBusy()) {
      setAudioNotice(
        'Âm thanh bài học đang được sử dụng. Bạn vẫn có thể đọc gợi ý và bấm nghe khi bài đã rảnh.',
      )
      return
    }
    setAudioNotice('')
    setPlaying(true)
    const turn = voiceMetrics.startTurn({
      mode: 'companion',
      direction: 'vi_only',
      input: 'replay',
    })
    const playback = startScopedSpeech(text, 'vi-VN', { ephemeral: true, turn, segment: 'speech' })
    const cancel = () => {
      playback.stop()
      turn.end('cancelled', 'user')
    }
    speech.current = cancel
    function finish(failed: boolean) {
      if (speech.current !== cancel) return
      speech.current = null
      setPlaying(false)
      turn.end(failed ? 'error' : 'ok')
      if (failed) setAudioNotice('Không phát được âm thanh. Bạn vẫn có thể đọc gợi ý bên dưới.')
    }
    void playback.done.then(
      () => finish(false),
      () => finish(true),
    )
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!question.trim() || request.current) return
    stopReading()
    setAudioNotice('')
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError('')
    setReply(null)
    const isCurrent = () => request.current === controller && !controller.signal.aborted
    try {
      const result = await sendCompanionMessageStream(
        learningHintMessage(activity, question),
        {
          onSafety: (safety) => {
            if (!isCurrent()) return
            setReply({ reply: '', safety })
            setSupport(safety)
          },
        },
        // Đóng hộp trợ giúp trong lúc chờ: thẻ về muộn hiện ở hộp chung.
        { signal: controller.signal, isCurrent, onLateSafety: publishSafetyNotice },
      )
      if (!isCurrent()) return
      setReply({ reply: result.reply, ...(result.safety ? { safety: result.safety } : {}) })
      if (result.safety) setSupport(result.safety)
      setQuestion('')
    } catch (err) {
      if (isCurrent()) setError(thongDiepLoiThanThien(err, 'Chưa nhận được câu trả lời.'))
    } finally {
      if (isCurrent()) {
        request.current = null
        setPending(false)
      }
    }
  }

  return (
    <div className="space-y-3">
      <div className="[&_canvas]:w-40 sm:[&_canvas]:w-48">
        <ConversationPortrait
          state={pending ? 'thinking' : playing ? 'speaking' : 'idle'}
          thinking={pending}
          portrait={preference.portrait}
          onChoose={(portrait) => {
            const next = { mode: '3d_cyber_avatar' as const, portrait }
            writePreference(userId, next)
            setPreference(next)
          }}
        />
      </div>
      <p className="text-sm text-content">
        Phiên trợ giúp không lưu vào lịch sử. Chỉ gửi câu bạn nhập, không lấy nội dung bài đang mở.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => setQuestion(activity[1])}
        className="min-h-11 rounded-lg border border-line-subtle px-3 text-left"
      >
        {activity[1]}
      </button>
      <form onSubmit={submit} className="space-y-2">
        <label htmlFor="learning-companion-question" className="block font-semibold">
          Câu hỏi của bạn
        </label>
        <VoiceField
          group="D1"
          scope={JSON.stringify([userId, activity[0]])}
          area
          id="learning-companion-question"
          value={question}
          maxLength={1200}
          disabled={pending}
          rows={2}
          autoComplete="off"
          onText={setQuestion}
          className="w-full rounded-lg border border-line-subtle bg-surface-raised p-2 text-content"
        />
        <button
          type="submit"
          disabled={pending || !question.trim()}
          className="min-h-11 rounded-lg border border-line-subtle px-3 font-semibold disabled:opacity-50"
        >
          Gửi câu hỏi
        </button>
      </form>
      {pending && <p role="status">Đang tìm gợi ý…</p>}
      {canRead && reply?.reply && !reply.safety && !pending && (
        <button
          type="button"
          onClick={playing ? stopReading : readReply}
          className="min-h-11 rounded-lg border border-line-subtle px-3"
        >
          {playing ? 'Dừng đọc' : 'Đọc gợi ý'}
        </button>
      )}
      {!pending && reply?.reply && !reply.safety && (
        <button
          type="button"
          className="min-h-11 rounded-lg border border-line-subtle px-3"
          onClick={() => {
            setQuestion((current) =>
              `${current ? current.trim() + '\n' : ''}Mình muốn hỏi tiếp về gợi ý: ${reply.reply.slice(0, 480)}`.slice(
                0,
                1200,
              ),
            )
          }}
        >
          Thêm gợi ý vào câu hỏi tiếp
        </button>
      )}
      {audioNotice && <p role="status">{audioNotice}</p>}
      {error && (
        <p role="alert" ref={errorRef}>
          {error} Câu hỏi vẫn còn trong ô nhập để bạn có thể thử lại.
        </p>
      )}
      {(reply?.reply || support) && (
        <section
          ref={replyBox}
          // Có thẻ hỗ trợ thì bỏ khung cuộn thấp, để các số gọi không khuất bên trong.
          className={`${support ? '' : 'max-h-[35dvh] overflow-y-auto '}space-y-2 rounded-lg border border-line-subtle p-3`}
          aria-live="polite"
          aria-label="Gợi ý của Bạn Đồng Hành"
        >
          {reply?.reply && <ChatProse text={reply.reply} />}
          {support && <CrisisSupportCard ref={supportRef} notice={support} />}
        </section>
      )}
    </div>
  )
}
