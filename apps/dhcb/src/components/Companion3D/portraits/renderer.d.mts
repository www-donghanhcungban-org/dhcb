import type { Frame } from './motion.mjs'
import type { Gesture } from './gestures'
import type { Character } from './characters'
export function camera(width: number, height: number): [number, number, number, number]
export function renderer(
  canvas: HTMLCanvasElement,
  bytes: ArrayBuffer,
  name: Character['name'],
  signal?: AbortSignal,
): Promise<{
  draw(frame: Frame & { gesture: Gesture; full: boolean }): void
  destroy(): void
}>

type Geometry = {
  position: Float32Array
  normal: Float32Array
  faces: Uint16Array
}
type Surface = Geometry & {
  name: string
  uv: Float32Array
  work: Float32Array
  socket?: { side: number; joint: number }
}
export function loadBinary(bytes: ArrayBuffer): {
  arm: Geometry[]
  meshes: Surface[]
  jpeg: Uint8Array
}
export function poseArms(
  fit: unknown,
  frame: { gesture: Gesture; full: boolean },
): { chain: Float32Array[]; cap: Float32Array }[]
export function morph(surface: Surface, weights: Frame['weights']): boolean
