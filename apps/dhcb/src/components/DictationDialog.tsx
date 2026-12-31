import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Mic, Square, X } from 'lucide-react'
import { erase, missing } from '../lib/tinyAsr/assets'
import { SpeechOverflow, type Language } from '../lib/tinyAsr/contract'
import { startEngine } from '../lib/tinyAsr/client'
import { capture, decode } from '../lib/tinyAsr/capture'

type Props = {
  id: string
  label: string
  en: boolean
  lang: Language
  fixed?: boolean
  close: () => void
  isCurrent: () => boolean
  onInsert: (text: string) => boolean
}
type Phase =
  | 'checking'
  | 'consent'
  | 'loading'
  | 'ready'
  | 'permission'
  | 'recording'
  | 'processing'
  | 'review'
  | 'failed'
const button = 'min-h-11 rounded-xl border border-line-strong px-4 font-semibold'
const primary =
  button +
  ' flex items-center justify-center gap-2 bg-accent-500 text-[#09090b] disabled:opacity-60'
function size(n: number) {
  return (n / 1048576).toFixed(2) + ' MiB'
}
export default function DictationDialog({
  id,
  label,
  en,
  lang,
  fixed,
  close,
  isCurrent,
  onInsert,
}: Props) {
  const t = (vi: string, english: string) => (en ? english : vi)
  const ref = useRef<HTMLDialogElement>(null)
  const [language, setLanguage] = useState(lang)
  const [phase, setPhase] = useState<Phase>('checking')
  const [needed, setNeeded] = useState(0)
  const [loaded, setLoaded] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const engine = useRef<ReturnType<typeof startEngine> | null>(null)
  const controller = useRef<AbortController | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const inserted = useRef(false)
  const cancel = () => {
    controller.current?.abort()
    close()
  }
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => {
      dialog.close()
      controller.current?.abort()
    }
  }, [])
  useEffect(() => {
    const leave = () => {
      if (document.hidden || !isCurrent()) cancel()
    }
    document.addEventListener('visibilitychange', leave)
    window.addEventListener('pagehide', cancel)
    window.addEventListener('storage', leave)
    const watch = window.setInterval(leave, 500)
    return () => {
      document.removeEventListener('visibilitychange', leave)
      window.removeEventListener('pagehide', cancel)
      window.removeEventListener('storage', leave)
      clearInterval(watch)
    }
  })
  useEffect(() => {
    if (phase !== 'recording') return
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 500)
    return () => clearInterval(timer)
  }, [phase])
  useEffect(() => {
    const c = new AbortController()
    controller.current = c
    async function init() {
      if (
        !window.isSecureContext ||
        !window.caches ||
        !navigator.locks ||
        !window.Worker ||
        !window.WebAssembly ||
        !window.DecompressionStream ||
        !window.MediaRecorder ||
        !window.OfflineAudioContext ||
        !navigator.mediaDevices?.getUserMedia
      )
        throw Error('UNSUPPORTED')
      const bytes = await missing(language)
      if (c.signal.aborted) return
      setNeeded(bytes)
      setPhase('consent')
    }
    init().catch(() => {
      if (!c.signal.aborted) setPhase('failed')
    })
    return () => c.abort()
  }, [language])
  async function prepare() {
    const signal = controller.current!.signal
    if (signal.aborted || !isCurrent()) return
    setPhase('loading')
    setLoaded(0)
    try {
      engine.current = startEngine(language, signal, needed)
      await engine.current.prepare(setLoaded)
      if (!signal.aborted) setPhase('ready')
    } catch {
      if (!signal.aborted) setPhase('failed')
    }
  }
  async function record() {
    const signal = controller.current!.signal
    if (signal.aborted || !isCurrent() || !engine.current) return
    setPhase('permission')
    setSeconds(0)
    setDraft('')
    setError('')
    try {
      const blob = await capture(signal, (finish) => {
        stop.current = finish
        setPhase('recording')
      })
      if (signal.aborted || !isCurrent()) return
      setPhase('processing')
      const pcm = await decode(blob, signal)
      signal.throwIfAborted()
      const text = await engine.current.transcribe(pcm)
      if (signal.aborted || !isCurrent()) return
      if (text.trim()) {
        setDraft(text)
        setPhase('review')
      } else {
        setError(
          t(
            'Chưa nghe rõ. Hãy nói lại hoặc nhập bằng bàn phím.',
            'No speech recognized. Try again or type.',
          ),
        )
        setPhase('ready')
      }
    } catch {
      if (!signal.aborted) setPhase('failed')
    }
  }
  function apply() {
    if (inserted.current || controller.current?.signal.aborted) return
    try {
      inserted.current = onInsert(draft)
      if (!inserted.current)
        setError(
          t(
            'Ô nhập đã thay đổi. Hãy đóng và chọn lại vị trí.',
            'Field changed. Close and select the position again.',
          ),
        )
    } catch (reason) {
      setError(
        reason instanceof SpeechOverflow
          ? t(
              'Cần rút ngắn thêm ' + reason.excess + ' ký tự.',
              'Shorten by ' + reason.excess + ' characters.',
            )
          : t(
              'Không thể chèn. Kiểm tra độ dài và vị trí.',
              'Check the length and cursor position.',
            ),
      )
    }
  }
  const review = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (phase === 'review') review.current?.focus()
  }, [phase])
  const setup = phase === 'consent' || phase === 'checking'
  return (
    <dialog
      id={id}
      ref={ref}
      aria-labelledby={id + '-title'}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(26rem,92vw)] overflow-auto rounded-3xl bg-surface-card p-5 text-content shadow-2xl backdrop:bg-black/70"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={id + '-title'} className="text-lg font-bold">
          {t('Nhập bằng giọng nói', 'Dictate on device')}
        </h2>
        <button
          type="button"
          aria-label={t('Đóng', 'Close')}
          className="grid size-11 shrink-0 place-items-center"
          onClick={cancel}
        >
          <X aria-hidden />
        </button>
      </div>
      <div className="space-y-4 text-sm">
        <p className="truncate font-medium">{label}</p>
        <p>
          {t(
            'Âm thanh ở trên máy. Bấm Chèn để đưa chữ vào ô, sau đó bạn quyết định gửi hoặc lưu.',
            'Audio stays on this device. Insert text, then choose whether to send or save.',
          )}
        </p>
        {setup && !fixed ? (
          <div className="flex gap-2">
            {(['vi', 'en'] as const).map((code) => (
              <button
                type="button"
                key={code}
                aria-pressed={code === language}
                className={button + (code === language ? ' bg-accent-500 text-[#09090b]' : '')}
                onClick={() => {
                  if (code !== language) {
                    setPhase('checking')
                    setLanguage(code)
                  }
                }}
              >
                {code === 'vi' ? 'Tiếng Việt' : 'English'}
              </button>
            ))}
          </div>
        ) : (
          <p>{language === 'vi' ? 'Tiếng Việt' : 'English'}</p>
        )}
        <div aria-live="polite">
          {phase === 'checking' && t('Đang kiểm tra…', 'Checking…')}
          {phase === 'loading' &&
            (loaded < needed
              ? t('Đang tải ', 'Downloading ') + size(loaded) + ' / ' + size(needed)
              : t('Đang kiểm tra gói…', 'Verifying model…'))}
          {phase === 'permission' && t('Đang chờ quyền micro…', 'Waiting for microphone…')}
          {phase === 'processing' && t('Đang nhận dạng trên máy…', 'Transcribing locally…')}
          {phase === 'failed' &&
            t(
              'Không thể nhận dạng trên máy. Kiểm tra bộ nhớ, trình duyệt và quyền micro hoặc gõ tay.',
              'Cannot dictate locally. Check storage, browser and microphone access, or type.',
            )}
          {phase === 'ready' &&
            t('Sẵn sàng. Mỗi đoạn tối đa 60 giây.', 'Ready. Up to 60 seconds per clip.')}
          {phase === 'recording' && t('Đang ghi âm', 'Recording')}
          {phase === 'review' &&
            t(
              'Bản chép có thể sai từ hoặc số. Hãy kiểm tra lại.',
              'Words or numbers may be incorrect. Please check the transcript.',
            )}
          {error && <p role="alert">{error}</p>}
        </div>
        {phase === 'review' && (
          <label className="block font-semibold">
            {t('Xem và sửa trước khi chèn', 'Review before inserting')}
            <textarea
              ref={review}
              onKeyDown={(e) => e.stopPropagation()}
              spellCheck={false}
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-500 bg-surface-card p-3 text-base text-content"
            />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {phase === 'consent' && (
            <button type="button" className={primary} onClick={prepare}>
              {needed
                ? t('Tải ', 'Download ') + size(needed)
                : t('Dùng gói đã tải', 'Use downloaded model')}
            </button>
          )}
          {(phase === 'consent' || phase === 'failed') && (
            <button
              type="button"
              className={button}
              onClick={async () => {
                try {
                  await erase(language)
                  cancel()
                } catch {
                  setError(t('Không xóa được gói.', 'Could not remove model.'))
                }
              }}
            >
              {t('Xóa gói', 'Remove model')}
            </button>
          )}
          {phase === 'review' && (
            <button type="button" className={primary} disabled={!draft.trim()} onClick={apply}>
              {t('Chèn', 'Insert')}
            </button>
          )}
          {(phase === 'ready' || phase === 'review') && (
            <button type="button" className={phase === 'ready' ? primary : button} onClick={record}>
              <Mic className="inline" size={16} aria-hidden />{' '}
              {phase === 'ready' ? t('Ghi âm', 'Record') : t('Ghi lại', 'Record again')}
            </button>
          )}
          {phase === 'recording' && (
            <button type="button" className={primary} onClick={() => stop.current?.()}>
              <Square size={16} aria-hidden />
              {t('Dừng', 'Stop')} · {seconds}s
            </button>
          )}
          <button type="button" onClick={cancel} className={button}>
            {t('Hủy', 'Cancel')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
