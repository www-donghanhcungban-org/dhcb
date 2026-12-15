import { drawCompanion } from './drawCompanion'
import { makeGestures } from './portraits/gestures'
import styles from './Portrait.module.css'
import React, { useEffect, useRef } from 'react'
import { Oculus15Viseme, AvatarEmotionType } from '@dhcb/core-contracts/avatarEmbodiment'
import { VisemeMorphingService } from '@dhcb/core-ai/visemeMorphingService'
import { startMotionAwareLoop } from '../../lib/motionAwareLoop'

// Mốc thời gian cho khung TĨNH khi người dùng bật "giảm chuyển động": ở giây thứ 1 chu kỳ
// chớp mắt (3,5s, chớp trong 0,12s đầu) đang ở pha MỞ MẮT — avatar đứng yên, không nhắm dở.
const STATIC_FRAME_MS = 1000

interface CyberTutorAvatar3DProps {
  isSpeaking?: boolean
  isListening?: boolean
  isThinking?: boolean
  currentSpeechAmplitude?: number
  currentIpaPhoneme?: string
  emotion?: AvatarEmotionType
  interactiveGaze?: boolean
  accentColor?: string
}

export default function CyberTutorAvatar3D({
  isSpeaking = false,
  isListening = false,
  isThinking = false,
  currentSpeechAmplitude = 0,
  currentIpaPhoneme = 'sil',
  emotion = 'neutral',
  interactiveGaze = true,
  accentColor = '#00f0ff',
}: CyberTutorAvatar3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const gaze = useRef({ x: 0, y: 0 })
  const gestures = useRef(makeGestures())
  const phase = isSpeaking
    ? 'speaking'
    : isListening
      ? 'recording'
      : isThinking
        ? 'thinking'
        : 'idle'
  // Viseme đang hoạt động là GIÁ TRỊ DẪN XUẤT thuần từ props — không cần state
  // + effect (tránh setState đồng bộ trong effect gây render dây chuyền).
  const activeViseme: Oculus15Viseme =
    isSpeaking && currentIpaPhoneme
      ? VisemeMorphingService.mapIpaToViseme(currentIpaPhoneme)
      : 'sil'

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactiveGaze || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const relativeX = (e.clientX - rect.left) / rect.width - 0.5
    const relativeY = (e.clientY - rect.top) / rect.height - 0.5
    gaze.current = {
      x: Math.max(-1, Math.min(1, relativeX * 2.2)),
      y: Math.max(-1, Math.min(1, relativeY * 2.2)),
    }
  }

  const handlePointerLeave = () => {
    gaze.current = { x: 0, y: 0 }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let smoothedWidth = 0.2
    let smoothedHeight = 0.05
    let smoothedIntensity = 0.3
    let smoothedGazeX = 0
    let smoothedGazeY = 0

    const render = (timestamp: number) => {
      const now = timestamp || STATIC_FRAME_MS
      const gesture = gestures.current(now / 1000, phase, 0, !timestamp)
      const w = canvas.width
      const h = canvas.height

      ctx.clearRect(0, 0, w, h)

      const idle = VisemeMorphingService.computeNaturalIdleState(now, gaze.current, emotion)

      smoothedGazeX = VisemeMorphingService.smoothStep(smoothedGazeX, idle.gazeX, 0.1)
      smoothedGazeY = VisemeMorphingService.smoothStep(smoothedGazeY, idle.gazeY, 0.1)

      const targetMorph = isSpeaking
        ? VisemeMorphingService.calculateMorphTarget(
            activeViseme,
            currentSpeechAmplitude || 0.7,
            now,
          )
        : idle.activeViseme

      smoothedWidth = VisemeMorphingService.smoothStep(smoothedWidth, targetMorph.mouthWidth, 0.25)
      smoothedHeight = VisemeMorphingService.smoothStep(
        smoothedHeight,
        targetMorph.mouthHeight,
        0.3,
      )
      smoothedIntensity = VisemeMorphingService.smoothStep(
        smoothedIntensity,
        targetMorph.ledIntensity,
        0.25,
      )

      ctx.save()
      ctx.scale(w / 340, h / 300)
      drawCompanion(ctx, {
        gesture,
        x: smoothedGazeX,
        y: smoothedGazeY,
        lift: Math.cos(now * 0.0015) * 2 + (1 - idle.breathPhase) * 2,
        blink: idle.blinkState,
        width: smoothedWidth,
        height: smoothedHeight,
        light: smoothedIntensity,
        speaking: isSpeaking,
        color: isListening ? '#4bffcb' : isSpeaking ? accentColor : idle.emotion.eyeGlowColor,
      })
      ctx.restore()
    }

    // [U6 · M3] Không tự gọi `requestAnimationFrame` vô hạn nữa: vòng lặp dừng khi người dùng
    // bật "giảm chuyển động" (vẽ một khung tĩnh), khi tab ẩn và khi avatar ra khỏi khung nhìn —
    // xem `lib/motionAwareLoop.ts`.
    return startMotionAwareLoop({
      draw: render,
      staticFrameTime: 0,
      target: containerRef.current,
    })
  }, [isSpeaking, isListening, phase, currentSpeechAmplitude, activeViseme, emotion, accentColor])

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`${styles.stage} relative flex justify-center overflow-hidden rounded-3xl border border-cyan-500/30 select-none`}
    >
      <div className={styles.stars} aria-hidden="true" />
      <svg
        className={styles.spectrum}
        viewBox="0 0 1100 160"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {[0, 1].map((side) => (
          <g key={side} transform={side ? 'translate(1100 0) scale(-1 1)' : undefined}>
            {Array.from({ length: 62 }, (_, i) => {
              const height =
                2 +
                Math.sin((i * Math.PI) / 62) ** 2 *
                  (6 + Math.sin(i * 0.19) ** 4 * 66) *
                  (0.35 + 0.65 * Math.cos(i * 0.92) ** 2)
              return (
                <rect
                  key={i}
                  x={i * 7}
                  y={80 - height / 2}
                  width="2.5"
                  height={height}
                  rx="1.25"
                  fill={isListening ? '#59ffd8' : '#5de9ff'}
                  opacity={0.22 + height / 110}
                />
              )
            })}
          </g>
        ))}
      </svg>
      <div
        role="status"
        className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-full border border-line-subtle bg-surface-card px-3 py-1.5 text-xs font-semibold text-content"
      >
        <span
          className={`h-2 w-2 rounded-full ${isListening ? 'bg-emerald-400' : 'bg-cyan-400'}`}
        />
        {isListening
          ? 'Đang nghe…'
          : isSpeaking
            ? 'Đang nói…'
            : isThinking
              ? 'Đang nghĩ…'
              : 'Sẵn sàng'}
      </div>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        width={680}
        height={600}
        className="relative h-auto w-[300px] max-w-full sm:w-[340px]"
      />
      {/* Ba nhãn "Interactive Gaze Active · 15 Oculus Morphing · PBR Cyber Shader" đã gỡ cùng
          lý do trên. */}
    </div>
  )
}
