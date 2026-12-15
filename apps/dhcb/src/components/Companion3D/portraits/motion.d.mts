import type { VisemeFrame } from '../../../lib/viseme'
export type Weights = Record<string, number>
export type Mood = 'speaking' | 'happy' | 'natural' | 'focus' | 'empathy' | 'surprise'
export interface Frame {
  yaw: number
  pitch: number
  roll: number
  breath: number
  drift: number
  weights: Weights
}
export function makeMotion(random?: () => number): {
  tick(
    now: number,
    data: {
      emotion: Mood
      mouth: Weights
      look: [number, number]
      reduced: boolean
      talking: boolean
    },
  ): Frame
  blink(now: number): void
}
export function mouthAt(cues: VisemeFrame[], ms: number): Weights
export function amplitudeShape(
  rms: number,
  low: number,
  middle: number,
  high: number,
  sibilant: number,
): Weights
