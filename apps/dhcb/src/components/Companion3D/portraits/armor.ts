import type { Original } from './characters'
import { fingers, fractions, foreLength, upperLength } from './skeleton'

// Các tấm giáp được tiện theo tiết diện elip, đơn vị như trong shader của chân dung.
// Gom các mảnh cùng chuyển động để mỗi khớp chỉ cần một lần vẽ.
type Ring = [y: number, radius: number, depth?: number, z?: number, rise?: number]
type Finish = [number, number, number, number]
const graphite: Finish = [0.09, 0.115, 0.16, 0]
const titanium: Finish = [0.39, 0.46, 0.56, 0]
const pulse: Finish = [0.2, 0.96, 1, 1]
const suits: Record<Original['name'], Finish> = {
  An: [0.85, 0.86, 0.94, 0],
  Linh: [0.5, 0.72, 0.84, 0],
  Minh: [0.11, 0.34, 0.57, 0],
  Khoa: [0.68, 0.72, 0.8, 0],
}

function mesh(segments: number) {
  const position: number[] = [],
    normal: number[] = [],
    metal: number[] = [],
    faces: number[] = []
  function shell(color: Finish, rings: Ring[], from = -Math.PI, to = Math.PI) {
    const start = position.length / 3
    rings.forEach(([y, w, d = w, z = 0, rise = 0], row) => {
      const a = rings[Math.max(0, row - 1)]!,
        b = rings[Math.min(row + 1, rings.length - 1)]!
      for (let i = 0; i <= segments; i++) {
        const theta = from + ((to - from) * i) / segments
        const s = Math.sin(theta),
          c = Math.cos(theta)
        position.push(w * s, y + rise * s * s, z + d * c)
        metal.push(...color)
        // Pháp tuyến từ tiếp tuyến quanh vòng và dọc vát cạnh.
        const dx = (b[1] - a[1]) * s
        const dy = b[0] - a[0] + ((b[4] ?? 0) - (a[4] ?? 0)) * s * s
        const dz = (b[3] ?? 0) - (a[3] ?? 0) + ((b[2] ?? b[1]) - (a[2] ?? a[1])) * c
        const slope = 2 * rise * c * s
        const nx = d * s * dy + slope * dz,
          ny = -d * s * dx - w * c * dz,
          nz = w * c * dy - slope * dx
        const length = Math.hypot(nx, ny, nz) || 1
        normal.push(nx / length, ny / length, nz / length)
        if (!row || !i) continue
        const k = start + row * (segments + 1) + i,
          j = k - segments - 1
        faces.push(j - 1, j, k, k, k - 1, j - 1)
      }
    })
  }
  function ball(y: number, r: number, color = graphite) {
    const rings: Ring[] = []
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI * (i / 10 - 0.5)
      rings.push([y + r * Math.sin(angle), r * Math.cos(angle)])
    }
    shell(color, rings)
  }
  function finish() {
    return {
      position: new Float32Array(position),
      normal: new Float32Array(normal),
      metal: new Float32Array(metal),
      faces: new Uint16Array(faces),
    }
  }
  return { shell, ball, finish }
}

function torso(name: Original['name']) {
  const { shell, finish } = mesh(48)
  const suit = suits[name]
  const core = name === 'Khoa' ? graphite : suit
  // Thắt lưng và các tấm giáp ở eo.
  shell(graphite, [
    [-1840, 397, 222],
    [-1620, 357, 220],
    [-1420, 333, 206],
    [-1130, 372, 224],
    [-900, 443, 248],
    [-687, 411, 246],
  ])
  shell(titanium, [
    [-1760, 393, 249],
    [-1650, 389, 236, 0, 28],
    [-1639, 355, 211, 0, 28],
  ])
  shell(graphite, [
    [-1740, 399, 256],
    [-1667, 395, 246, 0, 28],
  ])
  shell(suit, [
    [-1760, 132, 24, 251],
    [-1665, 151, 38, 242],
    [-1644, 132, 33, 233],
  ])
  shell(pulse, [
    [-1706, 77, 9, 279],
    [-1695, 77, 9, 279],
  ])
  for (let i = 0; i < 3; i++) {
    const y = -1625 + i * 161,
      w = 343 + i * 9
    shell(
      name === 'Khoa' ? titanium : graphite,
      [
        [y, w - 16, 218, 0, 88],
        [y + 16, w, 239, 0, 88],
        [y + 144, w + 12, 242, 0, 108],
        [y + 156, w - 2, 210, 0, 108],
      ],
      -0.91,
      0.91,
    )
    for (const sign of [-1, 1]) {
      const t = sign * 0.98
      shell(
        titanium,
        [
          [y + 42, w, 234, 0, 78],
          [y + 179, w + 16, 235, 0, 90],
        ],
        t - 0.036,
        t + 0.036,
      )
    }
  }
  // Yếm ngực lồng vào mép cắt của GLB.
  shell(graphite, [
    [-1240, 337, 235, 0, 85],
    [-1160, 391, 268, 0, 94],
    [-875, 447, 312, 0, 57],
    [-724, 458, 342, 0, 124],
    [-662, 422, 310, 0, 125],
  ])
  for (const sign of [-1, 1]) {
    const t = sign * 0.61
    shell(
      core,
      [
        [-1150, 355, 264, 0, 114],
        [-1126, 393, 291, 0, 114],
        [-965, 434, 330, 0, 106],
        [-824, 458, 348, 0, 108],
        [-739, 464, 356, 0, 129],
        [-719, 448, 338, 0, 129],
      ],
      t - 0.58,
      t + 0.58,
    )
    shell(
      titanium,
      [
        [-739, 465, 356, 0, 129],
        [-721, 460, 354, 0, 130],
      ],
      t - 0.58,
      t + 0.58,
    )
    shell(
      graphite,
      [
        [-721, 460, 354, 0, 130],
        [-700, 461, 356, 0, 130],
        [-689, 438, 324, 0, 130],
      ],
      t - 0.58,
      t + 0.58,
    )
    shell(
      pulse,
      [
        [-718, 461, 357, 0, 130],
        [-708, 462, 358, 0, 130],
      ],
      t - 0.21,
      t + 0.21,
    )
    shell(
      titanium,
      [
        [-1172, 373, 274, 0, 114],
        [-1151, 392, 289, 0, 114],
      ],
      t - 0.55,
      t + 0.55,
    )
    shell(
      pulse,
      [
        [-1141, 395, 291, 0, 114],
        [-1127, 397, 293, 0, 114],
      ],
      t - 0.38,
      t + 0.38,
    )
    const seam = sign * 0.84
    shell(
      titanium,
      [
        [-1092, 417, 309, 0, 88],
        [-967, 445, 344, 0, 105],
        [-801, 464, 357, 0, 118],
      ],
      seam - 0.023,
      seam + 0.023,
    )
    shell(
      graphite,
      [
        [-1043, 441, 324, 0, 94],
        [-966, 452, 340, 0, 107],
        [-804, 471, 356, 0, 121],
      ],
      seam + 0.024,
      seam + 0.087,
    )
  }
  shell(titanium, [
    [-1026, 35, 21, 320],
    [-796, 55, 27, 337],
    [-718, 34, 12, 332],
  ])
  shell(graphite, [
    [-994, 27, 21, 323],
    [-796, 46, 29, 342],
    [-729, 25, 13, 336],
  ])
  shell(pulse, [
    [-944, 9, 8, 354],
    [-797, 12, 10, 367],
    [-773, 8, 8, 365],
  ])
  return finish()
}

export function buildArm(suit: Finish, trim: Finish = titanium, glow: Finish = pulse) {
  const upper = mesh(28),
    fore = mesh(28),
    hand = mesh(24)
  upper.ball(7, 153)
  upper.shell(graphite, [
    [46, 131],
    [295, 106],
    [upperLength, 87],
  ])
  upper.shell(suit, [
    [-151, 1],
    [-142, 68],
    [-108, 115],
    [-53, 151],
    [6, 167],
    [68, 161],
    [130, 151],
    [174, 144],
    [183, 126],
  ])
  upper.shell(trim, [
    [173, 145],
    [191, 140],
    [207, 122],
  ])
  upper.shell(graphite, [
    [121, 156],
    [134, 154],
  ])
  upper.shell(glow, [
    [133, 154],
    [141, 152],
  ])
  upper.shell(trim, [
    [210, 126],
    [228, 126],
    [236, 110],
  ])
  upper.shell(suit, [
    [252, 108],
    [267, 123],
    [334, 128],
    [467, 115],
    [501, 91],
  ])
  upper.shell(glow, [
    [268, 124],
    [282, 127],
  ])
  upper.shell(
    graphite,
    [
      [292, 129],
      [326, 134],
      [466, 119],
      [485, 103],
    ],
    2.64,
    2.88,
  )
  upper.shell(
    trim,
    [
      [305, 130],
      [328, 135],
      [435, 124],
    ],
    2.7,
    2.8,
  )
  upper.shell(trim, [
    [504, 98],
    [527, 99],
    [541, 88],
  ])
  fore.ball(0, 111)
  fore.shell(graphite, [
    [0, 102],
    [189, 121],
    [foreLength, 67],
  ])
  fore.shell(trim, [
    [42, 107],
    [74, 125],
    [107, 122],
  ])
  fore.shell(suit, [
    [93, 115],
    [112, 132],
    [187, 140],
    [254, 129],
    [402, 91],
    [418, 82],
  ])
  fore.shell(
    graphite,
    [
      [114, 134],
      [192, 143],
      [269, 128],
      [384, 98],
    ],
    -1.24,
    -0.98,
  )
  fore.shell(
    glow,
    [
      [143, 139],
      [194, 145],
      [276, 128],
    ],
    -1.17,
    -1.09,
  )
  fore.shell(graphite, [
    [409, 89],
    [424, 92],
    [473, 81],
    [486, 72],
  ])
  fore.shell(glow, [
    [429, 93],
    [445, 90],
  ])
  fore.shell(trim, [
    [459, 85],
    [478, 83],
    [489, 69],
  ])
  hand.ball(0, 73)
  hand.shell(graphite, [
    [5, 75, 63],
    [85, 108, 61],
    [174, 112, 54],
    [210, 103, 36],
    [216, 1, 1],
  ])
  hand.shell(suit, [
    [33, 76, 63],
    [69, 106, 65],
    [152, 115, 60],
    [185, 104, 49],
    [192, 97, 40],
  ])
  hand.shell(trim, [
    [20, 76, 66],
    [33, 82, 67],
    [45, 83, 62],
  ])
  hand.shell(graphite, [
    [82, 56, 10, 60],
    [132, 64, 12, 58],
    [143, 54, 8, 55],
  ])
  hand.shell(glow, [
    [103, 32, 6, 68],
    [116, 32, 6, 68],
  ])
  const digits = fingers.flatMap(({ length }, i) =>
    fractions.map((fraction, j) => {
      const bone = mesh(12)
      const r = (i === 4 ? 29 : i === 3 ? 21 : 24) - j * 1.8
      const h = length * fraction
      bone.ball(0, r)
      bone.shell(suit, [
        [r * 0.4, r * 0.85],
        [r * 0.69, r],
        [h - r * 0.45, r * 0.91],
        [h, r * 0.74],
      ])
      if (j === 2) bone.ball(h - 2, r * 0.79, suit)
      return bone.finish()
    }),
  )
  return [upper.finish(), fore.finish(), hand.finish(), ...digits]
}

export function buildArmor(name: Original['name']) {
  return { torso: torso(name), arm: buildArm(suits[name]) }
}
