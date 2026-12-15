// Giữ nhãn cũ cho trình phát và cache trước đây. shape là tư thế chi tiết nếu có.
export type Viseme = 'PP' | 'FF' | 'AA' | 'OO' | 'REST'
export type SpeechShape =
  Viseme | 'EE' | 'EH' | 'IH' | 'UH' | 'UW' | 'ER' | 'R' | 'L' | 'SS' | 'SH' | 'TH' | 'DD' | 'KK'
export interface VisemeFrame {
  viseme: Viseme
  shape?: SpeechShape
  startMs: number
  endMs: number
}

export function legacyViseme(shape: SpeechShape): Viseme {
  switch (shape) {
    case 'PP':
    case 'FF':
    case 'REST':
      return shape
    case 'UW':
    case 'OO':
    case 'R':
    case 'SH':
      return 'OO'
    default:
      return 'AA'
  }
}

// Trọng số tương đối trong một từ, không phải thời điểm âm vị do nhà cung cấp trả về.
const duration: Record<SpeechShape, number> = {
  PP: 0.78,
  FF: 0.84,
  AA: 1.6,
  OO: 1.5,
  EE: 1.33,
  EH: 1.45,
  IH: 1.18,
  UH: 1.05,
  UW: 1.36,
  ER: 1.25,
  R: 0.72,
  L: 0.67,
  SS: 0.8,
  SH: 0.88,
  TH: 0.7,
  DD: 0.48,
  KK: 0.45,
  REST: 1,
}
export function shapeFrames(shapes: SpeechShape[], startMs: number, endMs: number): VisemeFrame[] {
  const frames: VisemeFrame[] = []
  const total = shapes.reduce((sum, s) => sum + duration[s], 0)
  let weight = 0,
    start = startMs
  for (const shape of shapes) {
    weight += duration[shape]
    const end = Math.round(startMs + ((endMs - startMs) * weight) / total)
    if (end > start) frames.push({ viseme: legacyViseme(shape), shape, startMs: start, endMs: end })
    start = end
  }
  return frames
}
