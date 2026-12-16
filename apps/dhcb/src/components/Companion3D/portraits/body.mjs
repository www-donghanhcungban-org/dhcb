import { profiles } from '../../../../../../scripts/portraits/profiles.mjs'
import { surface } from '../../../../../../scripts/portraits/sculpt.mjs'
import { upperLength, foreLength } from './skeleton'

// Mốc đo trên WebP, theo pixel: tâm gối (khoảng cách tới trục, Y),
// tâm cổ chân, đế giày trái/phải trên ảnh. Hai chân có thể đứng lệch nhau.
const legs = {
  su: [40, 956, 25, 1198, 1311, 1281],
  samurai: [95, 813, 118, 1015, 1103, 1106],
  rung: [98, 944, 126, 1182, 1271, 1278],
  chrome: [65, 798, 89, 1014, 1099, 1101],
  bien: [72, 804, 98, 1018, 1104, 1108],
  dongho: [88, 844, 113, 1024, 1126, 1128],
  kysu: [94, 986, 124, 1200, 1306, 1304],
  sen: [36, 962, 23, 1197, 1275, 1314],
  prism: [47, 939, 28, 1188, 1273, 1302],
  gothic: [92, 968, 126, 1194, 1295, 1295],
  son: [86, 823, 108, 1020, 1116, 1116],
  cat: [65, 828, 79, 1012, 1114, 1114],
  chihuy: [94, 948, 112, 1186, 1298, 1298],
  bach: [39, 944, 23, 1180, 1260, 1310],
  sao: [76, 947, 95, 1181, 1296, 1304],
  tuyet: [41, 954, 25, 1176, 1257, 1309],
  sun: [97, 971, 122, 1180, 1289, 1293],
  lam: [106, 971, 134, 1178, 1295, 1298],
  lua: [90, 803, 119, 1021, 1117, 1119],
  phong: [92, 831, 112, 1010, 1109, 1125],
  tim: [93, 807, 119, 1013, 1114, 1116],
  bang: [88, 824, 115, 1023, 1123, 1128],
  ngoc: [55, 813, 76, 1018, 1119, 1119],
  neon: [72, 797, 89, 1016, 1115, 1115],
  thep: [95, 819, 126, 1015, 1122, 1123],
  la: [48, 816, 47, 1023, 1116, 1115],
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
    chest,
    waist,
    belt,
    bust,
    core,
    offset,
    half,
    end,
    upper,
    elbow,
    mid,
    wrist,
    tip,
    radius,
  ] = points
  const [kneeX, knee, ankleX, ankle, left, right] = legs[id]
  const k = 710 / (chin - top)
  const y = (v) => 465 - (v - top) * k
  const head = chin - top
  const jointY = shoulder + half
  const shoulderX = offset * k
  const jointScale = [((elbow - jointY) * k) / upperLength, ((wrist - elbow) * k) / foreLength]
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
    meshes.push(m)
  }

  // Mỗi vòng có cao độ, tâm ngang, bán kính ngang và chiều sâu.
  // Tọa độ chiếu và UV cùng xuất phát từ một điểm trên ảnh.
  function solid(name, rings, side = 1, idleOnly = false) {
    const shape = surface(rings.length, 36, (row, t) => {
      const [v, center, r, d = r, z = 0] = rings[row]
      const a = 2 * Math.PI * (t - 0.5)
      const x = side * center + r * Math.sin(a)
      return [
        x * k,
        y(v),
        (z + d * Math.cos(a)) * k,
        256 + (1024 * (cx + x)) / width,
        64 + (1536 * v) / height,
      ]
    })
    const position = Float32Array.from(shape.position, (n) => n / 3200)
    meshes.push({
      name,
      position,
      work: position,
      normal: new Float32Array(shape.normal),
      uv: new Float32Array(shape.uv),
      faces: new Uint16Array(shape.faces),
      targets: [],
      color: [1, 1, 1, 1],
      idleOnly,
    })
  }
  // Phông cùng phối cảnh giữ chi tiết ngoài đường viền (vương miện, tua giáp,
  // bóng chân). Mặt, thân và tay chân có chiều sâu riêng phía trước phông.
  const plane = new Float32Array([
    -cx * k,
    y(0),
    -900,
    (width - cx) * k,
    y(0),
    -900,
    -cx * k,
    y(height),
    -900,
    (width - cx) * k,
    y(height),
    -900,
  ]).map((v) => v / 3200)
  meshes.push({
    name: 'Scene',
    position: plane,
    work: plane,
    normal: new Float32Array(12),
    uv: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    faces: new Uint16Array([0, 2, 1, 1, 2, 3]),
    targets: [],
    color: [1, 1, 1, 1],
    idleOnly: true,
  })
  const collar = Math.max(chin + head * 0.09, shoulder)
  const hip = core * 1.47
  solid('Breastplate', [
    [chin - head * 0.16, 0, temple * 0.54, temple * 0.5, -temple * 0.45],
    [chin, 0, temple * 0.62, temple * 0.57, -temple * 0.35],
    [collar, 0, temple * 0.73, temple * 0.62, -temple * 0.25],
    [collar + head * 0.1, 0, bust * 0.88, bust * 0.52],
    [chest - head * 0.17, 0, bust * 1.04, bust * 0.67],
    [chest, 0, bust, bust * 0.76],
    [chest + (waist - chest) * 0.38, 0, bust * 0.9, bust * 0.65],
    [waist - head * 0.16, 0, core * 1.05, core * 0.82],
    [waist, 0, core, core * 0.86],
    [(belt + waist) / 2, 0, core * 1.19, core * 0.94],
    [belt, 0, hip, core],
    [belt + head * 0.22, 0, hip * 0.87, core * 0.95],
    [belt + head * 0.58, 0, core * 0.18, core * 0.38],
  ])
  for (const side of [-1, 1]) {
    const sole = side < 0 ? left : right
    const r = core * 0.61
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
    solid(
      'Leg' + side,
      [
        [belt - head * 0.13, hip * 0.48, r * 0.6],
        [belt + head * 0.08, hip * 0.54, r * 1.18],
        [belt + head * 0.41, hip * 0.59, r * 1.22],
        [knee - head * 0.38, kneeX, r * 0.89],
        [knee - head * 0.18, kneeX, r * 0.76],
        [knee, kneeX, r * 0.86, r * 0.96],
        [knee + head * 0.18, kneeX, r * 0.77],
        [knee + (ankle - knee) * 0.38, (kneeX + ankleX) / 2, r * 0.94],
        [ankle - head * 0.19, ankleX, r * 0.57],
        [ankle, ankleX, r * 0.59],
        [ankle + (sole - ankle) * 0.49, ankleX, r * 0.8, r * 1.16, r * 0.34],
        [sole - head * 0.08, ankleX * 1.09, r * 0.97, r * 1.61, r * 0.65],
        [sole, ankleX * 1.09, r * 0.74, r * 1.37, r * 0.65],
      ],
      side,
    )
    const bent = side < 0 ? ['cat', 'chihuy', 'la'].includes(id) : ['chrome', 'bang'].includes(id)
    const handX = bent ? core * 1.22 : tip
    solid(
      'Arm' + side,
      [
        [shoulder, offset * 0.91, half * 0.35],
        [jointY, offset, half],
        [end, upper, radius * 1.24],
        [elbow, mid, radius * 0.84],
        [elbow + (wrist - elbow) * 0.28, (mid + handX) / 2, radius * 1.12],
        [wrist, handX, radius * 0.68],
        [wrist + radius * 1.3, handX, radius],
        [wrist + radius * 3.65, handX, radius * 0.34],
      ],
      side,
      true,
    )
  }

  function view(w, h, full) {
    const span = full ? height : belt - top + head * 0.19
    const size =
      Math.max(
        full ? span : span * 1.12,
        ((full ? width : 2 * (offset + half + head * 0.55)) * h) / w,
      ) * k
    return [(2 * h) / (size * w), 2 / size, 0, -y(full ? height / 2 : top + span / 2)]
  }
  return { meshes, view, shoulderX, shoulderY: y(jointY), jointScale, handScale, half: half * k }
}

// Tịnh tiến từng khớp theo chiều dài xương đã đo, giữ nguyên góc cử chỉ.
export function fitArm(body, side, joints) {
  const [upper, fore, hand] = joints
  const [a, b] = body.jointScale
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
    for (let i = 0; i < 12; i++)
      m[i] *= index < 2 && i >= 4 && i < 8 ? body.jointScale[index] : scale
  }
  return cap
}
