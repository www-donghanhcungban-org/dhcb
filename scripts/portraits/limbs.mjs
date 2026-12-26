import { surface } from './sculpt.mjs'
import {
  fingers,
  fractions,
  upperLength,
  foreLength,
} from '../../apps/dhcb/src/components/Companion3D/portraits/skeleton.ts'

// Vòng giáp theo tiết diện dọc khớp. UV đi theo đường tâm cánh tay của ảnh.
// Với tư thế chống hông, lấy vật liệu từ phía tay duỗi để tránh dính đai lưng.
export function limbs(profile, side) {
  const [end, upper, elbow, mid, wrist, tip, radius] = profile.arm
  const sample = { cat: 1, chihuy: 1, la: 1, chrome: -1, bang: -1 }[profile.id] ?? side
  const width = Math.max(0.82, Math.min(1.16, radius / 48))
  function sleeve(rings, start, stop, x0, x1, length, depth = 1, flip = false) {
    return surface(rings.length, 28, (i, t) => {
      const [v, r] = rings[i],
        angle = (2 * t - 1) * Math.PI
      const s = Math.sin(angle),
        c = Math.cos(angle),
        f = Math.min(1, Math.max(0, v))
      const u =
        768 +
        sample * (x0 + (x1 - x0) * f) +
        side * s * radius * 0.7 * (flip ? -1 : 1) * Math.min(1, r / 88)
      return [r * s * width, v * length, r * c * depth * width, u, start + (stop - start) * f]
    })
  }
  const upperShell = sleeve(
    [
      [-0.12, 1],
      [-0.04, 97],
      [0.18, 125],
      [0.3, 128],
      [0.35, 117],
      [0.41, 115],
      [0.62, 106],
      [0.73, 96],
      [0.76, 101],
      [0.81, 98],
      [0.82, 76],
      [0.91, 71],
      [0.96, 81],
      [1, 82],
      [1.08, 61],
      [1.12, 1],
    ],
    end - 78,
    elbow,
    upper,
    mid,
    upperLength,
    1,
    true,
  )
  const gauntlet = sleeve(
    [
      [-0.12, 1],
      [-0.06, 59],
      [0, 75],
      [0.09, 80],
      [0.1, 110],
      [0.14, 122],
      [0.18, 120],
      [0.21, 112],
      [0.32, 116],
      [0.48, 107],
      [0.74, 80],
      [0.85, 72],
      [0.86, 78],
      [0.92, 79],
      [0.93, 66],
      [1, 63],
      [1.08, 42],
      [1.1, 1],
    ],
    elbow,
    wrist,
    mid,
    tip,
    foreLength,
  )
  const palm = sleeve(
    [
      [-0.15, 1],
      [-0.08, 52],
      [0, 68],
      [0.13, 72],
      [0.22, 69],
      [0.32, 84],
      [0.58, 105],
      [0.84, 108],
      [0.97, 98],
      [1.04, 80],
      [1.06, 1],
    ],
    wrist,
    wrist + radius * 1.45,
    tip,
    tip - 5,
    210,
    0.49,
  )
  const digits = fingers.flatMap(({ length }, finger) =>
    fractions.map((portion, j) => {
      const r = (finger === 4 ? 28 : finger === 3 ? 19 : 23) * (1 - j * 0.105)
      const rings = [
        [-0.15, 0.1],
        [-0.09, 0.72],
        [0, 0.91],
        [0.1, 0.96],
        [0.17, 0.8],
        [0.21, 1],
        [0.3, 1.02],
        [0.69, 0.94],
        [0.82, 0.88],
        [0.87, 0.76],
        [0.97, 0.72],
        [1.05, 0.52],
        [1.1, 0.08],
      ]
      return surface(rings.length, 12, (i, t) => {
        const [v, f] = rings[i],
          a = 2 * Math.PI * t,
          x = Math.sin(a),
          z = Math.cos(a)
        const u = 768 + sample * (tip + radius * (0.26 * x - 0.12))
        const y = wrist + radius * (0.35 + 0.7 * v + (j === 1 ? 0.29 : 0))
        return [x * r * f, v * length * portion, z * r * f * 0.94, u, y]
      })
    }),
  )
  return [upperShell, gauntlet, palm, ...digits]
}
