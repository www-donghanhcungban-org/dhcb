import { profiles } from '../../../../../../scripts/portraits/profiles.mjs'
import { surface } from '../../../../../../scripts/portraits/sculpt.mjs'
import { contours } from '../../../../../../scripts/portraits/contours.mjs'
import { armJoints, upperLength, foreLength } from './skeleton'

// Tư thế nghỉ khác dáng buông thẳng, đo trên ảnh gốc theo pixel. Phần tử đầu là tay bên trái
// ảnh. elbow, wrist: khoảng cách tới trục và cao độ; angle: góc bàn tay quay vào thân theo độ;
// front: độ sâu cổ tay để bàn tay nằm trên mặt giáp thay vì xuyên qua.
const poses = {
  chrome: [null, { angle: 32, front: 56 }],
  cat: [{ elbow: [158, 425], wrist: [141, 520], angle: 38, front: 88 }, null],
  chihuy: [{ elbow: [208, 535], wrist: [157, 622], angle: 52, front: 90 }, null],
  bang: [null, { angle: 42, front: 88 }],
  la: [{ elbow: [160, 420], wrist: [113, 525], angle: 62, front: 73 }, null],
}
// Bàn tay trong ảnh che mất hông: lấy hoa văn từ bên đối diện, [bên bị che, Y đầu, Y cuối].
export const mirrors = {
  chrome: [1, 545, 660],
  kysu: [-1, 700, 815],
  chihuy: [-1, 612, 712],
  bang: [1, 572, 668],
  la: [-1, 495, 590],
}
// Tấm giáp, túi và vạt vải rời: [bên, độ nhô theo pixel, ...hàng Y, mép trong, mép ngoài].
const plates = {
  samurai: [-1, 1].flatMap((side) => [
    [side, 30, 610, 88, 145, 655, 100, 155],
    [side, 44, 564, 78, 134, 613, 89, 146],
    [side, 58, 513, 62, 105, 568, 77, 133],
  ]),
  cat: [
    [1, -40, 630, -15, 15, 700, -14, 14, 742, 3, 8],
    [
      -1, 8, 602, 60, 113, 625, 80, 126, 645, 95, 129, 700, 98, 114, 740, 99, 122, 780, 103, 135,
      800, 112, 122, 820, 120, 124,
    ],
    [
      1, 8, 484, 60, 86, 500, 50, 99, 520, 50, 105, 560, 55, 110, 600, 70, 124, 640, 90, 131, 680,
      95, 127, 700, 96, 128, 720, 106, 131, 740, 120, 125,
    ],
    [-1, 40, 495, 52, 98, 506, 50, 105, 540, 50, 108, 570, 51, 103, 590, 52, 99, 598, 60, 95],
  ],
}

const triples = (list) =>
  Array.from({ length: list.length / 3 }, (_, i) => list.slice(i * 3, i * 3 + 3))
function widthAt(rows, y, column = 2) {
  const i = rows.findIndex((row) => row[0] >= y)
  if (i <= 0) return rows.at(i)[column]
  const from = rows[i - 1]
  const to = rows[i]
  return from[column] + ((to[column] - from[column]) * (y - from[0])) / (to[0] - from[0])
}

export function bodyProfile(name) {
  return profiles.find((p) => p.name === name)
}

// GLB chuẩn hóa chiều cao đầu thành 710 đơn vị.
export function fitBody(model, profile, width, height) {
  const { id, points } = profile
  const [
    cx,
    top,
    ,
    ,
    ,
    ,
    chin,
    temple,
    shoulder,
    ,
    ,
    belt,
    bust,
    core,
    offset,
    half,
    ,
    ,
    elbow,
    ,
    wrist,
    tip,
    radius,
  ] = points
  const outline = contours[id]
  const headRows = triples(outline.head)
  const torso = triples(outline.torso)
  const legs = outline.legs.map(triples)
  const pads = outline.pads.map(triples)
  const sole = Math.max(...legs.map((rows) => rows.at(-1)[0]))
  const k = 710 / (chin - top)
  const y = (v) => 465 - (v - top) * k
  const head = chin - top
  const jointY = shoulder + half
  const shoulderX = offset * k
  const sleeves = outline.arms.map((rows) => rows && triples(rows))
  const centers = sleeves.map((rows) => {
    if (!rows) return null
    const middle = (v) => (widthAt(rows, v, 1) + widthAt(rows, v)) / 2
    const end = Math.min(wrist, rows.at(-1)[0])
    return { elbow: [middle(elbow), elbow], wrist: [middle(end), end] }
  })
  const pose = solveRest(centers.map((c, i) => ({ angle: 6, ...c, ...poses[id]?.[i] })))
  const handScale = (radius * k) / 105
  const meshes = []
  const lipShift = (model.lipOffset ?? 0) * 1536 * 2.5
  for (const m of model.meshes) {
    if (!m.head && !m.socket) continue
    // Đưa mặt, mắt và khoang miệng về cùng thước đo. GLB cũ nhân riêng Y với 1,07.
    if (m.head) {
      for (let j = 1; j < m.position.length; j += 3) {
        const v = (465 - m.position[j] * 3200) / 1.07
        // Lưới mặt theo đúng UV đã căn khe môi. Dời khoang miệng cùng lượng
        // để răng và lưỡi không lệch với môi khi há miệng.
        const depthFromTop =
          m.name === 'Face'
            ? (m.uv[((j - 1) / 3) * 2 + 1] * 1536 - 56) * 2.5
            : v + (m.color[3] ? 0 : lipShift)
        m.position[j] = (465 - depthFromTop) / 3200
      }
      m.work.set(m.position)
    }
    if (m.color[3]) {
      for (let i = 0; i < m.uv.length; i += 2) {
        m.uv[i] = (cx + (m.uv[i] * 1024 - 512) / profile.atlas[2]) / width
        m.uv[i + 1] = (top + (m.uv[i + 1] * 1536 - 56) / profile.atlas[2]) / height
      }
    }
    if (m.head && m.color[3]) shapeHead(m)
    meshes.push(m)
  }

  // Kéo viền mũ, tóc và tai nghe về đúng mép đo trên ảnh. Phần mặt ở giữa giữ nguyên.
  function shapeHead(m) {
    const rows = headRows
    const brow = top + head * 0.25
    const span = new Map()
    const cells = m.position.length / 3
    const at = (i) => [m.uv[i * 2] * width - cx, m.uv[i * 2 + 1] * height]
    for (let i = 0; i < cells; i++) {
      const [x] = at(i)
      const row = Math.floor(i / 109)
      span.set(row, Math.max(span.get(row) ?? 0, Math.abs(x)))
    }
    for (let i = 0; i < cells; i++) {
      let [x, v] = at(i)
      if (v < brow) v = rows[0][0] + ((v - top) * (brow - rows[0][0])) / (brow - top)
      const edge = widthAt(rows, v, x < 0 ? 1 : 2)
      if (m.name === 'Face') {
        const own = span.get(Math.floor(i / 109))
        const t = Math.max(0, Math.min(1, (Math.abs(x) / own - 0.7) / 0.3))
        x += Math.sign(x) * (edge - own) * t * t * (3 - 2 * t)
      } else x = Math.sign(x) * Math.min(Math.abs(x), edge)
      m.position[i * 3] = (x * k) / 3200
      m.position[i * 3 + 1] = y(v) / 3200
      m.uv[i * 2] = (cx + x) / width
      m.uv[i * 2 + 1] = v / height
    }
    m.work.set(m.position)
  }

  // Góc khớp từ mốc 2D và độ sâu cần có. Độ dài riêng từng tay ở tư thế nghỉ giữ khuỷu và cổ
  // tay đúng chỗ trên ảnh; khi cử động dùng độ dài chung của tay buông.
  function solveRest(list) {
    const bones = list.map(({ elbow: [ex, ey], wrist: [wx, wy], angle, front }) => {
      const flare = Math.atan2(ex - offset, ey - jointY)
      // Khuỷu lùi nhẹ ra sau, cẳng tay đưa nhẹ về trước như khi thả lỏng.
      const back = -0.1
      const upperPlan = Math.hypot(ex - offset, ey - jointY)
      const elbowZ = 68 / k + upperPlan * Math.tan(back)
      const forePlan = Math.hypot(wx - ex, wy - ey)
      const reachZ = front == null ? forePlan * 0.14 : front - elbowZ
      const lengths = [upperPlan / Math.cos(back), Math.hypot(forePlan, reachZ)]
      const elevation = Math.asin((ey - wy) / lengths[1])
      const inward = Math.asin((ex - wx) / (lengths[1] * Math.cos(elevation)))
      const angles = {
        flare,
        inward,
        elevation,
        tilt: Math.PI - (angle * Math.PI) / 180,
        depth: front == null ? 0.18 : 0,
        twist: front == null ? 1.1 : 2.85,
        spread: front == null ? 0.02 : 0.2,
        curl: front == null ? 0.42 : 0.3,
        indexCurl: front == null ? 0.34 : 0.18,
        swing: back - 0.13 - 0.46 * flare,
        roll: Math.atan2(-Math.sin(inward) * Math.sin(elevation), Math.cos(inward)),
      }
      return {
        angles,
        scale: [(lengths[0] * k) / upperLength, (lengths[1] * k) / foreLength],
      }
    })
    const hanging = bones.filter((_, i) => list[i].front == null)
    return {
      rest: bones.map((b) => b.angles),
      restScale: bones.map((b) => b.scale),
      scale: [0, 1].map((i) => Math.max(...hanging.map((b) => b.scale[i]))),
    }
  }

  // Mỗi vòng có cao độ, tâm ngang, bán kính ngang và chiều sâu.
  // Tọa độ chiếu và UV cùng xuất phát từ một điểm trên ảnh.
  function solid(name, rows, side = 1, extra) {
    const hidden = extra ? null : mirrors[id]
    // Cắt vòng ngay tại hai đầu vùng bị che để hoa văn không bị kéo giãn qua ranh giới.
    let rings = rows
    for (const v of hidden ? [hidden[1], hidden[1] + 0.01, hidden[2] - 0.01, hidden[2]] : []) {
      const i = rings.findIndex((ring) => ring[0] > v)
      if (i < 1) continue
      const [from, to] = [rings[i - 1], rings[i]]
      const t = (v - from[0]) / (to[0] - from[0])
      rings = [...rings.slice(0, i), from.map((n, j) => n + t * (to[j] - n)), ...rings.slice(i)]
    }
    const shape = surface(rings.length, 64, (row, t) => {
      const [v, center, r, d = r, z = 0] = rings[row]
      const a = 2 * Math.PI * (t - 0.5)
      const x = side * center + r * Math.sin(a)
      let from = x
      if (hidden && x * hidden[0] > 0 && v > hidden[1] && v < hidden[2]) {
        const [own, other] = hidden[0] < 0 ? [0, 1] : [1, 0]
        from = (-x * reach(other, v)) / reach(own, v)
      }
      return [
        x * k,
        y(v),
        (z + d * Math.cos(a)) * k,
        256 + (1024 * (cx + from)) / width,
        64 + (1536 * v) / height,
      ]
    })
    const position = Float32Array.from(shape.position, (n) => n / 3200)
    const mesh = {
      name,
      position,
      work: position,
      normal: new Float32Array(shape.normal),
      uv: new Float32Array(shape.uv),
      faces: new Uint16Array(shape.faces),
      targets: [],
      color: [1, 1, 1, 1],
      ...extra,
    }
    meshes.push(mesh)
    return mesh
  }
  // Nửa bề rộng ngoài của hông tại một cao độ, dùng để ghép hoa văn hai bên.
  function reach(index, v) {
    const rows =
      v < legs[index][0][0] ? torso.map(([h, l, r]) => [h, 0, index ? r : l]) : legs[index]
    return widthAt(rows, v)
  }
  const collar = Math.max(chin + head * 0.09, shoulder)
  const chestTop = torso[0][0]
  const crotch = legs[0].find((row) => row[1])[0]
  const hipDepth = core * 0.95
  // Trên ngực, vai che đường viền nên giữ tỷ lệ chung. Từ dưới nách theo đúng mép đo trên ảnh.
  const upper = [
    [chin - head * 0.16, 0, temple * 0.54, temple * 0.5, -temple * 0.45],
    [chin, 0, temple * 0.62, temple * 0.57, -temple * 0.35],
    [collar, 0, temple * 0.73, temple * 0.62, -temple * 0.25],
    [collar + head * 0.1, 0, bust * 0.88, bust * 0.52],
  ].filter((ring) => ring[0] < chestTop - 6)
  const trunk = torso.map(([v, l, r]) => {
    const t = Math.min(1, Math.max(0, (v - chestTop) / (belt - chestTop)))
    return [v, (r - l) / 2, (r + l) / 2, bust * 0.76 * (1 - t) + hipDepth * t]
  })
  const hips = legs[0]
    .filter(([v]) => v > torso.at(-1)[0] && v < crotch)
    .map(([v, , l]) => {
      const r = widthAt(legs[1], v)
      return [v, (r - l) / 2, (r + l) / 2, hipDepth]
    })
  const last = widthAt(legs[1], crotch)
  const span = widthAt(legs[0], crotch)
  solid('Breastplate', [
    ...upper,
    ...trunk,
    ...hips,
    [crotch, (last - span) / 2, (last + span) / 2, hipDepth * 0.8],
  ])
  for (const side of [-1, 1]) {
    const index = side < 0 ? 0 : 1
    const socket = offset * 0.72
    solid(
      'Socket' + side,
      [
        [shoulder + half * 0.17, socket, half * 0.26, half * 0.3, -half * 0.32],
        [jointY, socket, half, half * 0.72, -half * 0.35],
        [jointY + half * 0.83, socket, half * 0.87, half * 0.61, -half * 0.36],
        [jointY + half * 1.19, bust * 0.89, half * 0.08, half * 0.25, -half * 0.3],
      ],
      side,
    )
    const rows = legs[index]
    const floor = rows.at(-1)[0]
    const ankle = floor - head * 0.52
    solid(
      'Leg' + side,
      rows.map(([v, from, to]) => {
        const r = (to - from) / 2
        // Bàn chân dài về phía trước. Ảnh chính diện không cho biết chiều sâu thật.
        const foot = Math.min(1, Math.max(0, (v - ankle) / (head * 0.3)))
        return [v, (from + to) / 2, r, r * (1 + foot * 0.45), r * foot * 0.55]
      }),
      side,
    )
    // Cầu vai dựng theo đường viền ở tư thế nghỉ rồi đưa về hệ trục của khớp vai.
    const pad = pads[index]
    const old = meshes.findIndex((m) => m.name === 'Pauldron' + side)
    const { socket: mount } = meshes[old]
    meshes.splice(old, 1)
    const depth = half * 0.95
    const mesh = solid(
      'Pauldron' + side,
      pad.map(([v, from, to], row) => {
        const t = row / (pad.length - 1)
        return [v, (from + to) / 2, (to - from) / 2, depth * (0.45 + 0.55 * Math.sin(Math.PI * t))]
      }),
      side,
      { socket: mount },
    )
    const { upper: bone } = armJoints(side, pose.rest[index])
    const origin = [side * shoulderX, y(jointY), 0]
    const size = (half * k) / 183
    for (let i = 0; i < mesh.position.length; i += 3) {
      const p = [0, 1, 2].map((j) => mesh.position[i + j] * 3200 - origin[j])
      const n = [0, 1, 2].map((j) => mesh.normal[i + j])
      for (let c = 0; c < 3; c++) {
        const axis = [0, 1, 2].map((j) => bone[c * 4 + j])
        mesh.position[i + c] = (p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]) / size / 3200
        mesh.normal[i + c] = n[0] * axis[0] + n[1] * axis[1] + n[2] * axis[2]
      }
    }
  }
  // Hai đốt tay theo mép đo trên ảnh. Tay gập lấy mép và hoa văn của tay buông bên kia.
  for (const side of [-1, 1]) {
    const own = side < 0 ? 0 : 1
    const from = sleeves[own] ? own : 1 - own
    const rows = sleeves[from]
    const { elbow: bend, wrist: end } = centers[from]
    const shoulderPoint = [offset, jointY]
    // Da tay lấy trong lòng mép bàn tay đo trên ảnh thay cho vị trí ước lượng của GLB.
    const palmFrom = outline.hands[own] ? own : 1 - own
    const [near, far] = outline.hands[palmFrom]
    for (const m of meshes) {
      if (m.socket?.side !== side || m.socket.joint < 2) continue
      for (let i = 0; i < m.uv.length; i += 2) {
        const u = Math.abs(m.uv[i] * width - cx) - tip
        const x = (near + far) / 2 + ((u / (radius * 0.7)) * (far - near) * 0.85) / 2
        m.uv[i] = (cx + (palmFrom ? x : -x)) / width
      }
    }
    for (const [name, a, b, length, out] of [
      ['Upper', shoulderPoint, bend, upperLength, -1],
      ['Fore', bend, end, foreLength, 1],
    ]) {
      const mesh = meshes.find((m) => m.name === name + '.' + side)
      const steps = 20
      const shape = surface(steps + 3, 28, (row, t) => {
        const v = Math.min(1.04, Math.max(-0.06, ((row - 1) / steps) * 1.1 - 0.06))
        const h = a[1] + v * (b[1] - a[1])
        const inner = widthAt(rows, h, 1)
        const outer = widthAt(rows, h)
        // Thu nhỏ dưới cầu vai và quanh khuỷu để không lộ góc nhọn khi gập tay.
        const under = Math.max(0, (rows[0][0] - h) / (rows[0][0] - jointY))
        const joint = out < 0 ? (v - 0.94) / 0.1 : (0.08 - v) / 0.14
        const taper = (1 - 0.5 * Math.min(1, under)) * (1 - 0.4 * Math.max(0, joint))
        const r = ((outer - inner) / 2) * (row === 0 || row === steps + 2 ? 0.05 : taper)
        const angle = 2 * Math.PI * (t - 0.5)
        const x = (outer + inner) / 2 + r * Math.sin(angle)
        const axis = a[0] + v * (b[0] - a[0])
        const unit = k / handScale
        return [
          out * (x - axis) * unit,
          v * length,
          r * Math.cos(angle) * unit,
          256 + (1024 * (cx + (from ? x : -x))) / width,
          64 + (1536 * h) / height,
        ]
      })
      mesh.position = mesh.work = Float32Array.from(shape.position, (n) => n / 3200)
      mesh.normal = new Float32Array(shape.normal)
      mesh.uv = new Float32Array(shape.uv)
      mesh.faces = new Uint16Array(shape.faces)
    }
  }
  for (const [i, [side, lift, ...rows]] of (plates[id] ?? []).entries())
    solid(
      'Plate' + i,
      triples(rows).map(([v, from, to]) => [
        v,
        (from + to) / 2,
        (to - from) / 2,
        core * 0.12,
        lift < 0 ? lift : hipDepth * 0.55 + lift,
      ]),
      side,
      { plate: true },
    )

  function view(w, h, full) {
    const span = full ? sole - top + head * 0.65 : belt - top + head * 0.19
    const size =
      Math.max(full ? span : span * 1.12, (2 * (offset + half + head * 0.55) * h) / w) * k
    return [(2 * h) / (size * w), 2 / size, 0, -y(full ? (sole + top) / 2 : top + span / 2)]
  }
  return {
    meshes,
    view,
    shoulderX,
    shoulderY: y(jointY),
    jointScale: pose.scale,
    rest: pose.rest,
    restScale: pose.restScale,
    handScale,
    half: half * k,
  }
}

// Tịnh tiến từng khớp theo chiều dài xương đã đo, giữ nguyên góc cử chỉ.
export function fitArm(body, side, joints, scales = body.jointScale) {
  const [upper, fore, hand] = joints
  const [a, b] = scales
  const dx = side * body.shoulderX - upper[12]
  const dy = body.shoulderY - upper[13]
  const digits = joints.slice(3)
  for (let i = 12; i <= 14; i++) {
    const base = upper[i] + (i === 12 ? dx : i === 13 ? dy : 0)
    const elbow = base + (fore[i] - upper[i]) * a
    const wrist = elbow + (hand[i] - fore[i]) * b
    for (const digit of digits) digit[i] = wrist + (digit[i] - hand[i]) * body.handScale
    upper[i] = base
    fore[i] = elbow
    hand[i] = wrist
  }
  const cap = upper.slice()
  for (const [index, m] of [...joints, cap].entries()) {
    const scale = index === joints.length ? body.half / 183 : body.handScale
    for (let i = 0; i < 12; i++) m[i] *= index < 2 && i >= 4 && i < 8 ? scales[index] : scale
  }
  return cap
}
