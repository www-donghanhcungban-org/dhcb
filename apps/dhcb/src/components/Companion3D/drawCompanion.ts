// Tọa độ thiết kế 340 × 300. Cổ cố định sau mặt nạ, mắt và vỏ dịch chuyển khác nhau.
interface Pose {
  x: number
  y: number
  lift: number
  blink: number
  width: number
  height: number
  light: number
  color: string
  speaking: boolean
}
type Paint = string | CanvasGradient
export function drawCompanion(c: CanvasRenderingContext2D, p: Pose) {
  const gradient = (g: CanvasGradient, ...colors: string[]) => {
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  const vertical = (a: number, b: number, ...colors: string[]) =>
    gradient(c.createLinearGradient(0, a, 0, b), ...colors)
  const paint = (fill: Paint, edge?: Paint, width = 1) => {
    c.fillStyle = fill
    c.fill()
    if (edge) {
      c.strokeStyle = edge
      c.lineWidth = width
      c.stroke()
    }
  }
  const oval = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill: Paint,
    edge?: Paint,
    width = 1,
  ) => {
    c.beginPath()
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    paint(fill, edge, width)
  }
  const panel = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: Paint,
    edge?: Paint,
    width = 1,
  ) => {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    paint(fill, edge, width)
  }
  const glow = (size: number) => {
    c.shadowBlur = size * 2
    c.shadowColor = p.color
  }
  const pearl = vertical(-74, 76, '#ffffff', '#e1f3ff', '#afcde4', '#637f9f', '#c1faff')
  c.save()
  c.translate(170, 129)
  // Các vòng quỹ đạo, điểm sáng và ba vạch định vị phía sau đầu.
  for (const radius of [114, 132, 151]) {
    oval(0, 12, radius, radius, 'transparent', 'rgba(137,226,255,.17)', 0.75)
  }
  for (const [x, y, r] of [
    [-118, -47, 2],
    [114, 12, 3],
    [93, -82, 1.8],
    [-86, 111, 2],
  ] as const) {
    glow(6)
    oval(x, y, r, r, '#98f9ff')
  }
  glow(0)
  // Vai tròn và khớp nối bằng kim loại.
  const steel = vertical(78, 175, '#304b74', '#0c1936', '#102d49', '#09142c')
  panel(-33, 41, 66, 85, 18, steel, '#66829b', 2)
  for (const y of [73, 82, 91]) panel(-31, y, 62, 4, 2, '#385a77')
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    c.translate(80, 160)
    c.rotate(-0.32)
    oval(0, 0, 33, 48, steel, '#7397b7', 2)
    oval(4, 2, 28, 42, vertical(-40, 30, '#e5fcff', '#9ab9dc', '#426085', '#1f3755'), '#b0eeff')
    panel(14, -14, 4, 24, 2, p.color)
    c.restore()
  }
  c.beginPath()
  c.moveTo(-79, 179)
  c.bezierCurveTo(-91, 98, -46, 99, -31, 92)
  c.quadraticCurveTo(0, 105, 31, 92)
  c.bezierCurveTo(46, 99, 91, 98, 79, 179)
  paint(vertical(97, 178, '#6989ae', '#f4fcff', '#b0d0ed', '#5679a2'), '#b6e9fc', 1.4)
  oval(0, 100, 45, 14, steel, '#48678d', 2)
  oval(0, 98, 36, 9, '#182e4b', p.color, 2)
  c.beginPath()
  c.moveTo(-56, 124)
  c.quadraticCurveTo(0, 139, 56, 124)
  c.lineTo(36, 179)
  c.lineTo(-36, 179)
  paint(steel, '#8caec9', 2)
  oval(0, 151, 18, 18, '#081931', '#487ca0', 2)
  glow(7)
  oval(0, 151, 14, 14, '#0f3047', p.color, 1.4)
  c.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      r = i % 2 ? 4 : 10
    c.lineTo(r * Math.cos(a), 151 + r * Math.sin(a))
  }
  paint('#bdffff')
  glow(0)
  // Vỏ đầu và hai bên tai nghe.
  c.translate(p.x * 8, p.lift + p.y * 5)
  c.rotate(p.x * 0.055)
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(sign, 1)
    panel(74, -23, 29, 60, 14, vertical(-23, 37, '#b4d8ec', '#304f77', '#0c2241'), '#83daff', 1.3)
    panel(87, -17, 11, 46, 6, '#081d39', '#6094ad')
    glow(6)
    panel(91, -9, 3, 30, 2, p.color)
    glow(0)
    c.restore()
  }
  panel(-89, -75, 178, 155, 68, pearl, '#94e6ff', 1.5)
  panel(
    -87,
    -74,
    174,
    145,
    66,
    gradient(
      c.createRadialGradient(-28, -49, 5, 0, -19, 106),
      '#ffffff',
      '#f1f8ff',
      '#d6edff',
      '#7190b9',
      '#284e76',
    ),
  )
  panel(-13, -64, 26, 5, 3, '#98b4c8', '#fff')
  panel(-9, -63, 18, 2.5, 2, p.color)
  c.translate(p.x * 6, p.y * 4)
  panel(-79, -46, 158, 102, 47, vertical(-46, 56, '#4a6787', '#bad6e9', '#f6ffff'))
  panel(-76, -43, 152, 95, 44, '#041025', '#1e3952', 2)
  panel(
    -73,
    -40,
    146,
    89,
    41,
    vertical(-40, 49, '#284562', '#0d233e', '#030c21', '#08192e', '#173451'),
    '#337b97',
    0.8,
  )
  c.beginPath()
  c.moveTo(-64, -16)
  c.bezierCurveTo(-47, -51, 27, -38, 43, -30)
  c.bezierCurveTo(-21, -34, -41, -7, -64, -10)
  paint('rgba(188,233,255,.12)')
  c.translate(p.x * 5, p.y * 4)
  for (const sign of [-1, 1]) {
    const x = sign * 32
    const h = Math.max(3, 26 * (1 - p.blink))
    glow(10)
    panel(x - 7, -5 - h / 2, 14, h, 7, p.color)
    glow(0)
    if (h > 9) panel(x - 4, -5 - h / 2 + 2, 8, 6, 4, '#caffff')
    for (let j = 0; j < 3; j++) panel(sign * (42 + j * 5) - 1.3, 15, 2.6, 6, 1.3, '#59a9bd')
  }
  glow(5)
  if (p.speaking) {
    oval(0, 20, 5 + 15 * p.width, 2 + 11 * p.height, p.color, '#d9ffff', p.light)
  } else {
    c.beginPath()
    c.moveTo(-11, 15)
    c.quadraticCurveTo(0, 28, 11, 15)
    c.lineCap = 'round'
    c.strokeStyle = p.color
    c.lineWidth = 3.6
    c.stroke()
  }
  c.restore()
}
