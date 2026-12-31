import { VoiceField } from '@core/VoiceField'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { articulation } from './speechMotion'
import { vietnameseCues } from './vietnameseCues'

export type Preview = (() => ReturnType<typeof articulation> | null) | null
type Props = { onPreview: (read: Preview) => void }
const control =
  'min-h-11 rounded-xl border border-line-subtle bg-surface-raised px-3 text-sm font-semibold text-content'

export default function VoicePreview({
  onPreview,
  open,
  setOpen,
}: Props & { open: boolean; setOpen: (value: boolean) => void }) {
  const id = useId()
  return (
    <div className="min-w-0 space-y-2 text-sm text-content">
      <button
        type="button"
        className={control}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Đóng thử giọng' : 'Thử giọng'}
      </button>
      <div id={id} hidden={!open}>
        {open && <LocalPlayer onPreview={onPreview} />}
      </div>
    </div>
  )
}

function LocalPlayer({ onPreview }: Props) {
  const [status, setStatus] = useState('')
  const [playing, setPlaying] = useState(false)
  const [slow, setSlow] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const audio = useRef<HTMLAudioElement | null>(null)
  const [spokenText, setSpokenText] = useState('')
  const changeText = useRef<((text: string) => void) | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  const dispose = useCallback(() => {
    const player = audio.current
    audio.current = null
    onPreview(null)
    changeText.current = null
    setSpokenText('')
    if (!player) return
    player.onerror = null
    player.onloadedmetadata = null
    player.pause()
    URL.revokeObjectURL(player.src)
    player.removeAttribute('src')
    player.load()
  }, [onPreview])
  useEffect(() => {
    function hide() {
      if (document.hidden) audio.current?.pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      dispose()
    }
  }, [dispose])

  function choose(file: File) {
    if (file.size > 8 * 1024 * 1024 || !file.size) {
      dispose()
      setDuration(0)
      setPlaying(false)
      setStatus('Chọn tệp có âm thanh và dung lượng tối đa 8 MB.')
      return
    }
    dispose()
    setTime(0)
    setSlow(false)
    setPlaying(false)
    setDuration(0)
    const player = new Audio()
    player.preload = 'auto'
    audio.current = player
    setStatus('Đang đọc bản ghi…')
    const current = () => audio.current === player
    function fail(reason: string) {
      if (!current()) return
      dispose()
      setDuration(0)
      setPlaying(false)
      setStatus(reason)
    }
    const invalid = 'Không đọc được âm thanh. Hãy thử tệp WAV hoặc MP3.'
    player.onerror = () => fail(invalid)
    player.onloadedmetadata = async () => {
      player.onloadedmetadata = null
      if (!current()) return
      if (!Number.isFinite(player.duration) || player.duration > 180) {
        fail('Chọn bản ghi dài tối đa 3 phút.')
        return
      }
      try {
        const context = new OfflineAudioContext(1, 1, 16000)
        const decoded = await context.decodeAudioData(await file.arrayBuffer())
        if (!current()) return
        if (!decoded.length || decoded.duration > 180) {
          fail('Chọn bản ghi dài tối đa 3 phút.')
          return
        }
        const pcm = new Float32Array(decoded.length)
        for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
          const samples = decoded.getChannelData(channel)
          for (let i = 0; i < pcm.length; i++) {
            pcm[i] = pcm[i]! + samples[i]! / decoded.numberOfChannels
          }
        }
        const rate = decoded.sampleRate
        changeText.current = (text) => {
          const cues = vietnameseCues(text, pcm, rate)
          setStatus(
            cues.length
              ? 'Đã ước lượng khẩu hình theo lời đọc.'
              : 'Khẩu hình đang theo tín hiệu âm thanh.',
          )
          onPreview(() => {
            if (!current() || player.paused || player.ended || player.readyState < 2) return null
            return articulation(pcm, rate, player.currentTime, cues)
          })
        }
        changeText.current('')
        setDuration(player.duration)
      } catch {
        fail(invalid)
      }
    }
    player.onplay = () => current() && setPlaying(true)
    player.onpause = () => current() && setPlaying(false)
    player.ontimeupdate = () => current() && setTime(player.currentTime)
    player.src = URL.createObjectURL(file)
  }

  function toggle() {
    const player = audio.current
    if (!player) return
    if (!player.paused) player.pause()
    else {
      void player.play().catch(() => {
        if (audio.current === player) setStatus('Không phát được bản ghi. Hãy thử lại.')
      })
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <p>Chỉ xử lý trên máy của bạn. Tối đa 8 MB và 3 phút.</p>
      <input
        ref={input}
        type="file"
        accept="audio/*"
        aria-label="Tệp thử giọng"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) choose(file)
        }}
      />

      <button type="button" className={control} onClick={() => input.current?.click()}>
        {duration ? 'Đổi bản ghi' : 'Chọn bản ghi'}
      </button>
      <p role="status">{status}</p>
      {duration > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={control} onClick={toggle}>
              {playing ? 'Tạm dừng' : 'Phát thử'}
            </button>
            <button
              type="button"
              className={control}
              aria-pressed={slow}
              onClick={() => {
                if (audio.current) audio.current.playbackRate = slow ? 1 : 0.5
                setSlow(!slow)
              }}
            >
              Chậm ½×
            </button>
          </div>
          <input
            type="range"
            aria-label="Vị trí phát"
            className="block min-h-11 w-full min-w-0"
            min={0}
            max={duration}
            step={0.01}
            value={time}
            onChange={(event) => {
              const next = event.target.valueAsNumber
              if (audio.current) audio.current.currentTime = next
              setTime(next)
            }}
          />
          <label htmlFor={id}>Lời đọc tiếng Việt (tùy chọn)</label>
          <VoiceField
            group="D7"
            area
            lang="vi"
            fixed
            value={spokenText}
            id={id}
            rows={2}
            maxLength={1800}
            className="block w-full min-w-0 rounded-xl border border-line-subtle bg-surface p-2 text-base text-content"
            onText={(value) => {
              setSpokenText(value)
              changeText.current?.(value)
            }}
          />
        </>
      )}
    </div>
  )
}
