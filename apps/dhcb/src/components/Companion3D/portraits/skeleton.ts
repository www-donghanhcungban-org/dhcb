import type { ArmPose } from './gestures'

// Ma trận cột cho WebGL. Gốc ở cổ, +Y lên trên, +Z về phía người xem.
// Trục Y cục bộ chạy dọc mỗi đốt. X của bàn tay hướng về ngón út, Z ra lòng bàn tay.
export type Joint = Float32Array
const { sin, cos } = Math
export const upperLength = 615
export const foreLength = 525
export const fingers = [
  { x: -78, y: 208, length: 192 },
  { x: -26, y: 216, length: 211 },
  { x: 26, y: 209, length: 197 },
  { x: 76, y: 194, length: 159 },
  { x: -74, y: 74, length: 174 },
]
export const fractions = [0.44, 0.32, 0.24]

function basis(x: number, y: number, z: number, tilt: number, depth: number, twist: number) {
  const c = cos(tilt),
    s = sin(tilt),
    d = cos(depth),
    h = sin(depth)
  const r = cos(twist),
    t = sin(twist)
  return new Float32Array([
    c * r - s * h * t,
    s * r + c * h * t,
    -d * t,
    0,
    -s * d,
    c * d,
    h,
    0,
    c * t + s * h * r,
    s * t - c * h * r,
    d * r,
    0,
    x,
    y,
    z,
    1,
  ])
}

export function point(m: Joint, x: number, y: number, z = 0): [number, number, number] {
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
  ]
}

function child(parent: Joint, local: Joint) {
  for (let i = 0; i < 16; i += 4) {
    const x = local[i]!,
      y = local[i + 1]!,
      z = local[i + 2]!
    for (let j = 0; j < 3; j++)
      local[i + j] =
        parent[j]! * x + parent[j + 4]! * y + parent[j + 8]! * z + (i === 12 ? parent[12 + j]! : 0)
  }
  return local
}

export function armJoints(side: 1 | -1, pose: ArmPose) {
  const {
    flare,
    inward,
    elevation,
    tilt,
    depth,
    twist,
    spread,
    curl,
    indexCurl,
    swing = 0,
    roll = 0,
  } = pose
  const upper = basis(522, -624, 68, Math.PI + flare, 0.13 + 0.46 * flare + swing, 0)
  // Cẳng tay xoay quanh khuỷu với chiều dài bất biến, kể cả giữa hai tư thế.
  const fore = new Float32Array(16)
  // Đổi hệ trục: nâng từ hướng thẳng ra trước, sau đó khép vào thân.
  fore.set([
    cos(inward),
    0,
    sin(inward),
    0,
    -sin(inward) * cos(elevation),
    sin(elevation),
    cos(inward) * cos(elevation),
    0,
    -sin(inward) * sin(elevation),
    -cos(elevation),
    cos(inward) * sin(elevation),
    0,
    ...point(upper, 0, upperLength),
    1,
  ])
  if (roll)
    for (let i = 0; i < 3; i++) {
      const x = fore[i]!,
        z = fore[8 + i]!
      fore[i] = cos(roll) * x + sin(roll) * z
      fore[8 + i] = cos(roll) * z - sin(roll) * x
    }
  const hand = basis(...point(fore, 0, foreLength), tilt, depth, twist)
  if (side === -1)
    for (const m of [upper, fore, hand]) for (let i = 0; i < 16; i += 4) m[i] = -m[i]!
  const digits = fingers.map(({ x, y, length }, i) => {
    const thumb = i === 4
    const bend = thumb ? curl * 0.5 : i === 0 ? indexCurl : curl * (0.87 + i * 0.08)
    const splay = thumb ? 0.52 + spread * 0.44 : (1.45 - i) * spread * 0.16
    const base = child(
      hand,
      basis(x, y, thumb ? 18 : 0, splay, thumb ? 0.54 : bend * 0.65, thumb ? 1.07 : 0),
    )
    const mid = child(base, basis(0, length * fractions[0]!, 0, 0, bend, 0))
    const tip = child(mid, basis(0, length * fractions[1]!, 0, 0, bend * 0.66, 0))
    return [base, mid, tip]
  })
  return { upper, fore, hand, digits }
}
