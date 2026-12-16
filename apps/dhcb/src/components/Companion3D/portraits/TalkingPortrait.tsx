import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { startMotionAwareLoop } from '../../../lib/motionAwareLoop'
import { peekSharedAudio } from '../../../lib/sharedAudio'
import type { CompanionVoiceState } from '../../CompanionStudios/studioTypes'
import { background, type Character } from './characters'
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

function backdrop(name: string) {
  let tint = '#96cbec'
  if (/Diệp|Ngọc|Xanh|Bạc Hà|Phong/.test(name)) tint = '#88dcc2'
  if (/Samurai|Hổ Phách|Học Giả|Sa Mạc|Thái Dương|Kỹ Sư|Bạch Kim/.test(name)) tint = '#ffca89'
  if (/Tử Quang|Neon|Hắc Tinh|Ngân Hà|Lăng Kính/.test(name)) tint = '#c7b4ff'
  if (/Băng|Bắc Cực|Đại Dương|Lam Quang/.test(name)) tint = '#72d9ee'
  return [
    'radial-gradient(ellipse at 50% 31%, #fff 2%, #ffffff00 56%)',
    'linear-gradient(145deg, #ffffffd9, ' + tint + 'cc 56%, ' + tint + '73)',
    'url("' + background + '")',
  ].join(', ')
}

export default function TalkingPortrait({ character, state, thinking, fallback }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const preview = useRef<Preview>(null)
  const onPreview = useCallback((read: Preview) => {
    preview.current = read
  }, [])
  const gaze = useRef<[number, number]>([0, 0])
  const activity = useRef({ state, thinking })
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    activity.current = { state, thinking }
  }, [state, thinking])
  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const abort = new AbortController()
    let cleanup: (() => void) | undefined
    async function mount(surface: HTMLCanvasElement) {
      if (!surface.getContext('webgl', { alpha: true, antialias: true })) throw Error('WebGL')
      // StrictMode có thể dọn lượt đầu ngay sau khi gắn. Chỉ lượt còn hiển thị
      // sau khi nạp trình vẽ mới được tải GLB và giải mã ảnh.
      const module = await import('./renderer.mjs')
      if (abort.signal.aborted) return
      const response = await fetch(character.model, { signal: abort.signal })
      if (!response.ok) throw Error(String(response.status))
      const bytes = await response.arrayBuffer()
      if (abort.signal.aborted) return
      const gpu = await module.renderer(surface, bytes, character.name)
      if (abort.signal.aborted) {
        gpu.destroy()
        return
      }
      cleanup = () => gpu.destroy()
      const start = performance.now()
      const motion = makeMotion()
      const gestures = makeGestures('gesture' in character ? character.gesture : undefined)
      let nextFrame = 0
      function draw(now: number) {
        const reduced = now === 0
        const { state: current, thinking: waiting } = activity.current
        const local = !reduced && !waiting && current === 'idle' ? preview.current?.() : null
        const phase = local ? 'speaking' : current
        const speaking = phase === 'speaking' && !reduced
        if (!reduced && now + 0.5 < nextFrame) return
        const period =
          1000 / (speaking || waiting || phase === 'recording' || now - start < 2200 ? 60 : 30)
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
          gesture,
          roll: frame.roll + gesture.lean,
          pitch: frame.pitch + gesture.nod,
        })
      }
      const stop = startMotionAwareLoop({ draw, target: surface, staticFrameTime: 0 })
      cleanup = () => {
        stop()
        gpu.destroy()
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
          width={800}
          height={800}
          role="img"
          aria-label={'Bạn đồng hành ' + character.name}
          className="block aspect-square h-auto w-full max-w-[min(24rem,60dvh)]"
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
      {status === 'ready' && state === 'idle' && !thinking && (
        <VoicePreview onPreview={onPreview} />
      )}
    </>
  )
}
