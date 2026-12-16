// Tiết diện kín theo kinh tuyến. Trục Y hướng lên, mặt nhân vật hướng +Z.
// UV chỉ lấy phần bán thân trong cùng một ảnh gốc, không dùng hình mẫu khác.
const clamp = (x) => Math.max(0, Math.min(1, x))
const fall = (x, w) => Math.exp(-((x / w) ** 2))
export function surface(rows, columns, vertex, seam = -1) {
  const position = [],
    normal = [],
    uv = [],
    faces = [],
    targets = {}
  for (let r = 0; r < rows; r++) {
    for (let j = 0; j <= columns; j++) {
      const index = position.length / 3
      function move(key, x, y, z = 0) {
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 0.045) return
        const track = (targets[key] ??= { indices: [], delta: [] })
        track.indices.push(index)
        track.delta.push(x, y, z)
      }
      const [x, y, z, u, v] = vertex(r, j / columns, move)
      position.push(x, y, z)
      if (u !== undefined) uv.push((u - 256) / 1024, (v - 64) / 1536)
      if (r && j && r !== seam) {
        const a = index - columns - 1
        faces.push(a - 1, index - 1, index, a - 1, index, a)
      }
    }
  }
  const edge = (a, b) => [0, 1, 2].map((i) => position[b * 3 + i] - position[a * 3 + i])
  for (let r = 0; r < rows; r++)
    for (let j = 0; j <= columns; j++) {
      const i = r * (columns + 1) + j
      const [a, b, c] = edge(i - (r ? columns + 1 : 0), i + (r === rows - 1 ? 0 : columns + 1))
      const [d, e, f] = edge(i - (j ? 1 : 0), i + (j === columns ? 0 : 1))
      const x = b * f - c * e,
        y = c * d - a * f,
        z = a * e - b * d,
        len = Math.hypot(x, y, z)
      if (len < 0.0001) normal.push(0, 0, 1)
      else normal.push(x / len, y / len, z / len)
    }
  return { position, normal, faces, uv: uv.length ? uv : undefined, targets }
}

function interpolate(keys, t) {
  const i = keys.findIndex(([x]) => t <= x)
  if (i === 0) return keys[0][1]
  if (i < 0) return keys.at(-1)[1]
  const [x, a] = keys[i - 1],
    [y, b] = keys[i]
  return a + ((b - a) * (t - x)) / (y - x)
}

export function sculpt(model, profile) {
  const {
    face: [cx, top, eye, span, mouth, lip, chin],
    helmet: [temple, ear, jaw],
    body: [shoulder, chest, waist, belt, bust, core],
  } = profile
  const scale = 710 / (chin - top)
  const lift = (y) => 465 - (y - top) * scale * 1.07
  const mouthArc = (x) =>
    (profile.id === 'la' || profile.id === 'ngoc' ? 4 : 1.5) *
    clamp((x / lip) ** 2) *
    fall(x, lip * 1.6)
  const outline = [
    [top, 5],
    [top + 6, 32],
    [top + 17, 55],
    [top + 35, 76],
    [top + 54, temple * 0.87],
    [eye - 42, temple * 0.97],
    [eye, temple],
    [eye + 34, temple * 0.94],
    [mouth - 12, jaw],
    [mouth + 13, jaw * 0.89],
    [chin - 15, 44],
    [chin - 5, 30],
    [chin, 10],
  ]
  const rows = [
    top,
    top + 6,
    top + 17,
    top + 35,
    top + 54,
    eye - 48,
    eye - 40,
    eye - 32,
    eye - 26,
    eye - 21,
    eye - 16,
    eye - 12,
    eye - 9,
    eye - 6,
    eye - 3,
    eye,
    eye + 3,
    eye + 6,
    eye + 9,
    eye + 12,
    eye + 17,
    eye + 23,
    eye + 30,
    eye + 37,
    eye + 44,
    eye + 49,
    mouth - 27,
    mouth - 22,
    mouth - 17,
    mouth - 12,
    mouth - 8,
    mouth - 5,
    mouth - 2,
    mouth,
    mouth,
    mouth + 2,
    mouth + 5,
    mouth + 9,
    mouth + 13,
    mouth + 18,
    mouth + 24,
    mouth + 30,
    chin - 16,
    chin - 8,
    chin - 3,
    chin,
  ].sort((a, b) => a - b)
  const cut = rows.lastIndexOf(mouth)
  const head = surface(
    rows.length,
    108,
    (row, t, move) => {
      const angle = (2 * t - 1) * Math.PI,
        c = Math.cos(angle),
        v = rows[row]
      const width = interpolate(outline, v),
        x = Math.sin(angle) * width,
        abs = Math.abs(x)
      const front = clamp(c * 2)
      const y = v - mouthArc(x) * fall(v - mouth, 18) * front
      const dy = v - eye,
        dx = abs - span,
        l = v - mouth,
        side = Math.sign(x)
      const socket = fall(dx, 22) * fall(dy, 12)
      const nose = fall(x, 11) * fall(dy - 30, 26) * 18 + fall(x, 15) * fall(dy - 48, 10) * 13
      const cheek = fall(dx - 4, 25) * fall(dy - 26, 25) * 8
      const ridge = fall(dx, 26) * fall(dy + 19, 10) * 6
      const rim = fall(x, lip) * fall(l, 13)
      const depth = interpolate(
        [
          [top, 3],
          [top + 17, 72],
          [top + 54, 102],
          [eye, 113],
          [mouth, 99],
          [chin - 14, 73],
          [chin, 15],
        ],
        v,
      )
      const inset = clamp((v - mouth) / (chin - mouth))
      const z = depth * c - 12 + inset * 66 + front * (nose + cheek + ridge - 8 * socket + rim * 8)
      if (c > 0.25) {
        const lid = fall(dx, 17) * fall(dy, 10)
        const blink = clamp((24 - Math.abs(dx)) / 10) * clamp((20 - Math.abs(dy)) / 12)
        move(
          x > 0 ? 'eyeBlinkLeft' : 'eyeBlinkRight',
          0,
          (dy - 2) * blink * scale * 1.015,
          2 * blink,
        )
        move('eyeWide', 0, -dy * lid * 0.8)
        move('lookLeft', 10 * lid, 0)
        move('lookRight', -10 * lid, 0)
        move('lookUp', 0, 6 * lid)
        move('lookDown', 0, -6 * lid)
        const brow = fall(dx, 25) * fall(dy + 23, 10)
        move('browUp', 0, 15 * brow)
        move('browKnit', -side * 6 * brow, -8 * brow)
        const aperture = Math.max(0, 1 - (x / lip) ** 2)
        const corner = fall(abs - lip * 0.83, lip * 0.57) * fall(l, 15)
        const lower = row >= cut
        const jawWeight = clamp((jaw - abs) / 45) * clamp(l / 23)
        move(
          'jawOpen',
          0,
          lower
            ? -scale * (13 * aperture * fall(l, 30) + 6 * jawWeight)
            : 3 * aperture * fall(l, 10),
          lower ? -8 * jawWeight : 0,
        )
        move('mouthSmile', side * 9 * corner, 15 * corner, 2 * corner)
        move('mouthFrown', 0, -9 * corner)
        move('mouthFunnel', -x * 0.92 * fall(l, 16) * fall(x, lip * 1.2), 0, 20 * rim)
        move('mouthStretch', side * 15 * corner, 1.5 * corner)
        move('mouthPress', 0, l * rim * 0.8)
        move(
          'mouthLowerLipBite',
          0,
          lower ? 4 * rim * aperture : 0,
          lower ? -7 * rim * aperture : 0,
        )
      }
      return [x * scale, lift(y), z * scale, cx + x, y]
    },
    cut,
  )
  model.attach(model.mesh('Face', head), 1)
  // Bên trong miệng, răng và lưỡi là ba lớp có chiều sâu sau khe môi.
  for (const [name, material, w, from, to, z] of [
    ['Oral', 1, 1.18, -6, 22, 69],
    ['Teeth', 2, 0.81, -6, 2.5, 76],
    ['Tongue', 3, 0.67, 10, 17, 74],
  ]) {
    const part = surface(4, 20, (row, t, move) => {
      const x = (2 * t - 1) * lip * w
      const y = from + ((to - from) * row) / 3 - (material === 2 ? 2 : 0) * (2 * t - 1) ** 2
      if (material === 2) {
        move('dentalLift', 0, -4)
        move('mouthFunnel', 0, 7)
        move('jawOpen', 0, -1.5)
        move('mouthSmile', 0, 6 * (2 * t - 1) ** 2)
      }
      if (material === 3) {
        move('tongueUp', 0, 20, 2)
        move('jawOpen', 0, -5)
      }
      return [x * scale, lift(mouth + y - mouthArc(x)), (z - 10 * (2 * t - 1) ** 2) * scale]
    })
    model.attach(model.mesh(name, part, material), 1)
  }
  for (const side of [-1, 1]) {
    const earY = eye + 15,
      r = ear - temple + 11
    const pod = surface(13, 20, (row, t) => {
      const p = (row / 12 - 0.5) * Math.PI,
        c = Math.cos(p),
        a = (2 * t - 1) * Math.PI
      const x = side * (ear - r) + r * c * Math.sin(a),
        y = earY + 35 * Math.sin(p)
      return [x * scale, lift(y), c * Math.cos(a) * 108, cx + x, y]
    })
    model.attach(model.mesh('Audio' + side, pod), 1)
  }
  // Cổ nằm trong mũ ngay cả khi gật đầu.
  const neck = Math.max(chin + 6, shoulder)
  const rings = [
    [chin + 1, 54, -145, 120],
    [chin + 3, 61, -255, 139],
    [neck, 70, -322, 160],
    [neck + 10, 102, -373, 180],
    [neck + 25, bust * 0.82, -407, 196],
    [neck + 37, bust, -455, 209],
    [Math.max(neck + 48, shoulder + 67), bust + 7, -540, 246],
    [chest - 45, bust + 4, -624, 280],
    [chest, bust, -744, 316],
    [chest + 43, bust - 4, -841, 313],
    [chest + 81, bust - 13, -927, 275],
    [chest + 118, (bust + core) * 0.5, -1037, 258],
    [waist - 26, core + 9, -1171, 237],
    [waist, core, -1262, 223],
    [waist + 55, core + 3, -1402, 236],
    [belt - 68, core + 21, -1535, 246],
    [belt - 30, core + 40, -1640, 253],
    [belt, core + 48, -1740, 257],
    [belt + 21, core + 50, -1801, 248],
    [belt + 22, 1, -1802, 1],
  ]
  const widthScale = (425 + (bust - 170) * 0.65) / bust
  const torso = surface(rings.length, 52, (row, t) => {
    const [y, r, h, d] = rings[row],
      a = (2 * t - 1) * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a)
    const x = r * s
    const plate = fall(Math.abs(s) - 0.47, 0.31) * fall(h + 765, 164) * clamp(c * 3)
    return [x * widthScale, h, d * c + 43 * plate - 51 * clamp((h + 392) / 208), cx + x, y]
  })
  model.attach(model.mesh('Breastplate', torso))
}

// Mỗi tấm bảo vệ vai xoay theo khớp tay tương ứng.
export function shoulderPlate(profile, side) {
  const [offset, top, half, height] = profile.cap
  const rings = [
    [-169, 5],
    [-158, 61],
    [-129, 118],
    [-86, 154],
    [-34, 175],
    [23, 183],
    [97, 177],
    [151, 165],
    [186, 151],
    [192, 131],
  ]
  return surface(rings.length, 36, (row, t) => {
    const [y, r] = rings[row],
      a = (2 * t - 1) * Math.PI,
      s = Math.sin(a),
      c = Math.cos(a)
    const v = (y + 169) / 361
    const x = -r * s * Math.min(1.12, 0.64 + half / 250)
    const u = profile.face[0] + side * (offset + half * ((v - 0.5) * 0.32 - x / 206))
    return [x, y + 19 * s, r * c * 1.05, u, top + height * (0.06 + 0.86 * v)]
  })
}
