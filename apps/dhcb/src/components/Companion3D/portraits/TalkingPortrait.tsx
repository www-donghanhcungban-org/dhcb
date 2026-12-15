import { useEffect, useRef, useState, type ReactNode } from 'react'
import { startMotionAwareLoop } from '../../../lib/motionAwareLoop'
import { peekSharedAudio } from '../../../lib/sharedAudio'
import type { CompanionVoiceState } from '../../CompanionStudios/studioTypes'
import { background, type Character } from './characters'
import { makeMotion, type Mood } from './motion.mjs'
import { speechMouth } from './speechMotion'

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

export default function TalkingPortrait({ character, state, thinking, fallback }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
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
      const gpu = await module.renderer(surface, bytes)
      if (abort.signal.aborted) {
        gpu.destroy()
        return
      }
      cleanup = () => gpu.destroy()
      const start = performance.now()
      const motion = makeMotion()
      let nextFrame = 0
      function draw(now: number) {
        const reduced = now === 0
        const { state: phase, thinking: waiting } = activity.current
        const speaking = phase === 'speaking' && !reduced
        if (!reduced && now + 0.5 < nextFrame) return
        const period = 1000 / (speaking ? 60 : 30)
        nextFrame = reduced ? 0 : Math.max(now - period * 0.5, nextFrame) + period
        const frame = motion.tick(reduced ? 0 : (now - start) / 1000, {
          reduced,
          talking: speaking,
          look: gaze.current,
          emotion: waiting && phase === 'idle' ? 'focus' : moods[phase],
          mouth: speaking ? speechMouth(peekSharedAudio()) : {},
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
        const an = character.name === 'An'
        gpu.draw({ ...frame, center: an ? 569 : 596, zoom: an ? 1.01 : 1.09 })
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
    <div
      className="relative flex justify-center overflow-hidden rounded-3xl bg-cover bg-center"
      style={{ backgroundImage: 'url("' + background + '")' }}
    >
      <canvas
        width={640}
        height={640}
        role="img"
        aria-label={'Bạn đồng hành ' + character.name}
        className="block aspect-square h-auto w-full max-w-80"
        style={{
          maskImage: 'linear-gradient(to right, transparent, black 7%, black 93%, transparent)',
        }}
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
  )
}
