import type { Frame } from './motion.mjs'
export function renderer(
  canvas: HTMLCanvasElement,
  bytes: ArrayBuffer,
): Promise<{
  draw(frame: Frame & { zoom: number; center: number }): void
  destroy(): void
}>
