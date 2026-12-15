import type { Frame } from './motion.mjs'
import type { Gesture } from './gestures'
import type { Character } from './characters'
export function camera(width: number, height: number): [number, number, number, number]
export function renderer(
  canvas: HTMLCanvasElement,
  bytes: ArrayBuffer,
  name: Character['name'],
): Promise<{
  draw(frame: Frame & { gesture: Gesture }): void
  destroy(): void
}>
