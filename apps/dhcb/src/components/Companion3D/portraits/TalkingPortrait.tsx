import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { REDUCED_MOTION_QUERY, startMotionAwareLoop } from '../../../lib/motionAwareLoop'
import { peekSharedAudio } from '../../../lib/sharedAudio'
import type { CompanionVoiceState } from '../../CompanionStudios/studioTypes'
import type { Character } from './characters'
import { makeMotion, type Mood } from './motion.mjs'
import { speechMouth } from './speechMotion'
import VoicePreview, { type Preview } from './VoicePreview'
import { makeGestures } from './gestures'

type Props = {
  character: Character
  state: CompanionVoiceState
  thinking: boolean
  fallback: ReactNode
}
const moods: Record<CompanionVoiceState, Mood> = {
  idle: 'natural',
  recording: 'empathy',
  transcribing: 'focus',
  thinking: 'focus',
  speaking: 'speaking',
}

// Trình duyệt thường trả lại ngữ cảnh đồ hoạ ngay. Quá hạn này thì dùng Robot thay khung trống.
const CONTEXT_WAIT_MS = 4000

function backdrop(name: string) {
  let tint = '#96cbec'
  if (/Diệp|Ngọc|Xanh|Bạc Hà|Phong/.test(name)) tint = '#88dcc2'
  if (/Samurai|Hổ Phách|Học Giả|Sa Mạc|Thái Dương|Kỹ Sư|Bạch Kim/.test(name)) tint = '#ffca89'
  if (/Tử Quang|Neon|Hắc Tinh|Ngân Hà|Lăng Kính/.test(name)) tint = '#c7b4ff'
  if (/Băng|Bắc Cực|Đại Dương|Lam Quang/.test(name)) tint = '#72d9ee'
  return [
    'radial-gradient(ellipse 21% 3% at 50% 95%, #26384a50, transparent)',
    'radial-gradient(ellipse at 50% 31%, #fff 2%, #ffffff00 56%)',
    'linear-gradient(145deg, #ffffffd9, ' + tint + 'cc 56%, ' + tint + '73)',
  ].join(', ')
}

export default function TalkingPortrait({ character, state, thinking, fallback }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const preview = useRef<Preview>(null)
  const onPreview = useCallback((read: Preview) => {
    preview.current = read
  }, [])
  const gaze = useRef<[number, number]>([0, 0])
  const [previewOpen, setPreviewOpen] = useState(false)
  const idle = state === 'idle' && !thinking
  if (!idle && previewOpen) setPreviewOpen(false)
  const full = idle && !previewOpen
  const activity = useRef({ state, thinking, full, previewOpen })
  const redraw = useRef<(() => void) | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    activity.current = { state, thinking, full, previewOpen }
    redraw.current?.()
  }, [state, thinking, full, previewOpen])
  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const abort = new AbortController()
    let cleanup: (() => void) | undefined
    async function mount(surface: HTMLCanvasElement) {
      if (!surface.getContext('webgl2', { alpha: true, antialias: true })) throw Error('WebGL 2')
      // StrictMode có thể dọn lượt đầu ngay sau khi gắn. Chỉ lượt còn hiển thị
      // mới được tải trình vẽ và GLB song song.
      await Promise.resolve()
      if (abort.signal.aborted) return
      const [module, response] = await Promise.all([
        import('./renderer.mjs'),
        fetch(character.model, { signal: abort.signal }),
      ])
      if (!response.ok) throw Error(String(response.status))
      const bytes = await response.arrayBuffer()
      if (abort.signal.aborted) return
      const gpu = await module.renderer(surface, bytes, character.name, abort.signal)
      if (abort.signal.aborted) {
        gpu.destroy()
        return
      }
      let lost: ReturnType<typeof setTimeout> | undefined
      const waitForContext = () => {
        clearTimeout(lost)
        lost = setTimeout(() => {
          // Tab ẩn có thể chỉ được trả ngữ cảnh khi mở lại; đếm lại từ lúc đó.
          if (document.visibilityState === 'hidden') return
          cleanup?.()
          cleanup = undefined
          redraw.current = null
          setStatus('failed')
        }, CONTEXT_WAIT_MS)
      }
      const onRestored = () => {
        clearTimeout(lost)
        lost = undefined
      }
      const onVisible = () => {
        if (lost !== undefined && document.visibilityState !== 'hidden') waitForContext()
      }
      surface.addEventListener('webglcontextlost', waitForContext)
      surface.addEventListener('webglcontextrestored', onRestored)
      document.addEventListener('visibilitychange', onVisible)
      const release = () => {
        onRestored()
        surface.removeEventListener('webglcontextlost', waitForContext)
        surface.removeEventListener('webglcontextrestored', onRestored)
        document.removeEventListener('visibilitychange', onVisible)
        gpu.destroy()
      }
      cleanup = release
      const start = performance.now()
      const motion = makeMotion()
      const gestures = makeGestures(character.gesture)
      let nextFrame = 0
      let lastActive = 0
      let slowFrames = 0
      let maxRatio = 3
      let pausedFrame = false
      function draw(now: number) {
        const { state: current, thinking: waiting, previewOpen: open } = activity.current
        const local = now !== 0 && open ? preview.current?.() : null
        // Khi chưa phát hoặc đang sửa lời, giữ một khung tĩnh thay vì vẽ lại
        // toàn bộ hình 3D mỗi nhịp. Đọc lại đồng hồ âm thanh ngay khi phát.
        const paused = open && !local
        if (now && paused && pausedFrame) return
        pausedFrame = paused
        const reduced = now === 0 || paused
        const phase = local ? 'speaking' : current
        const speaking = phase === 'speaking' && !reduced
        if (!reduced && now + 0.5 < nextFrame) return
        const active = speaking || waiting || phase === 'recording' || now - start < 2200
        const period = 1000 / (active ? 60 : 30)
        // Chỉ hạ độ phân giải sau nhiều khung chậm liên tiếp ở chế độ 60 Hz.
        // Không tính lúc nghỉ, khi ẩn tab hoặc khi người học chọn giảm chuyển động.
        const elapsed = now - lastActive
        slowFrames =
          active && !reduced && lastActive && elapsed > 25 && elapsed < 250 ? slowFrames + 1 : 0
        lastActive = active && !reduced ? now : 0
        if (slowFrames >= 18 && maxRatio > 1) {
          maxRatio--
          slowFrames = 0
          resize()
        }
        nextFrame = reduced ? 0 : Math.max(now - period * 0.5, nextFrame) + period
        const time = reduced ? 0 : (now - start) / 1000
        const mouth = local ?? (speaking ? speechMouth(peekSharedAudio()) : {})
        const gesture = gestures(
          time,
          waiting && phase === 'idle' ? 'thinking' : phase,
          mouth.onset,
          reduced,
          mouth.energy,
        )
        const frame = motion.tick(time, {
          reduced,
          talking: speaking,
          look: gaze.current,
          emotion: waiting && phase === 'idle' ? 'focus' : moods[phase],
          mouth,
        })
        if (reduced)
          Object.assign(frame, {
            weights: { mouthSmile: 0.24 },
            yaw: 0,
            pitch: 0,
            roll: 0,
            drift: 0,
            breath: 0,
          })
        if (gesture.smile && !speaking)
          frame.weights.mouthSmile = Math.min(1, (frame.weights.mouthSmile ?? 0) + gesture.smile)
        gpu.draw({
          ...frame,
          full: activity.current.full,
          gesture,
          roll: frame.roll + gesture.lean,
          pitch: frame.pitch + gesture.nod,
        })
      }
      redraw.current = () => {
        if (window.matchMedia(REDUCED_MOTION_QUERY).matches) draw(0)
      }
      // Khung 24rem ở 3×, lấy mẫu 2× trên màn hình thường để giữ nét ngón tay và viền tóc.
      function resize() {
        const ratio = Math.min(maxRatio, Math.max(2, window.devicePixelRatio))
        const size = Math.min(1152, Math.round(surface.clientWidth * ratio))
        if (!size || size === surface.width) return
        surface.width = surface.height = size
        pausedFrame = false
        redraw.current?.()
      }
      resize()
      const observer = new ResizeObserver(resize)
      observer.observe(surface)
      const stop = startMotionAwareLoop({ draw, target: surface, staticFrameTime: 0 })
      cleanup = () => {
        observer.disconnect()
        stop()
        release()
      }
      setStatus('ready')
    }
    void mount(target).catch(() => {
      if (!abort.signal.aborted) {
        cleanup?.()
        cleanup = undefined
        setStatus('failed')
      }
    })
    return () => {
      redraw.current = null
      abort.abort()
      cleanup?.()
    }
  }, [character])
  if (status === 'failed')
    return (
      <>
        {fallback}
        <p role="status" className="text-sm text-content">
          Chưa tải được {character.name}. Đang dùng Robot.
        </p>
      </>
    )
  return (
    <>
      <div
        className="relative flex justify-center overflow-hidden rounded-3xl bg-cover bg-center"
        style={{ backgroundImage: backdrop(character.name) }}
      >
        <canvas
          data-view={full ? 'full' : 'portrait'}
          width={800}
          height={800}
          role="img"
          aria-label={'Bạn đồng hành ' + character.name}
          className="relative block aspect-square h-auto w-full max-w-[min(24rem,60dvh)]"
          ref={canvas}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            if (rect.width && rect.height)
              gaze.current = [
                (2 * (event.clientX - rect.left)) / rect.width - 1,
                1 - (2 * (event.clientY - rect.top)) / rect.height,
              ]
          }}
          onPointerLeave={() => {
            gaze.current = [0, 0]
          }}
        />
        {status === 'loading' && (
          <p
            role="status"
            className="absolute inset-0 grid place-items-center bg-black/80 text-sm text-white"
          >
            Đang tải {character.name}…
          </p>
        )}
      </div>
      {status === 'ready' && idle && (
        <VoicePreview onPreview={onPreview} open={previewOpen} setOpen={setPreviewOpen} />
      )}
    </>
  )
}
