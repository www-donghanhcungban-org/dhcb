import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { collection, type Character } from './characters'
import { loadBinary, poseArms } from './renderer.mjs'
import { bodyProfile, fitBody } from './body.mjs'
import { makeGestures, type Gesture } from './gestures'

function body(character: Character) {
  const data = readFileSync(
    'apps/dhcb/src/components/Companion3D/portraits/assets/' +
      new URL(character.model).pathname.split('/').pop(),
  )
  const profile = bodyProfile(character.name)
  const source = readFileSync('docs/design/companion/' + profile.source)
  const width = source.readUInt16LE(26) & 0x3fff
  const height = source.readUInt16LE(28) & 0x3fff
  const fit = fitBody(loadBinary(Uint8Array.from(data).buffer), profile, width, height)
  const points: number[] = profile.points
  const scale = 710 / (points[6]! - points[1]!)
  // Đổi tọa độ dựng hình về pixel ảnh gốc: khoảng cách ngang tới trục và cao độ.
  const pixel = (m: Float32Array) => [m[12]! / scale, points[1]! + (465 - m[13]!) / scale] as const
  return { fit, points, scale, pixel }
}
const reduced = (character: Character) =>
  makeGestures(character.gesture)(0, 'idle', 0, true) as Gesture
const flat = (joints: ReturnType<typeof poseArms>) =>
  joints.flatMap(({ chain, cap }) => [...chain, cap].flatMap((m) => [...m]))

describe.each(collection)('$name ở khung toàn thân', (character) => {
  const { fit, points, pixel } = body(character)
  const still = poseArms(fit, { gesture: reduced(character), full: true })

  it('nâng một tay lên chào, tay kia giữ nguyên, rồi về đúng tư thế nghỉ riêng', () => {
    const tick = makeGestures(character.gesture)
    const active = character.gesture.leftHanded ? 1 : 0
    const wrists: number[] = []
    const palms: number[] = []
    let last = still
    for (let i = 0; i <= 240; i++) {
      last = poseArms(fit, { gesture: tick(i / 60, 'idle'), full: true })
      expect(flat([last[1 - active]!])).toEqual(flat([still[1 - active]!]))
      wrists.push(last[active]!.chain[2]![13]!)
      palms.push(last[active]!.chain[2]![4]!)
    }
    // Khung đầu chưa giật khỏi tư thế nghỉ.
    expect(Math.abs(wrists[0]! - still[active]!.chain[2]![13]!)).toBeLessThan(1)
    // Cổ tay lên ngang vai (sai khác nhỏ theo tỉ lệ cánh tay), bàn tay cao hơn vai.
    const shoulder = still[active]!.chain[0]![13]! - 60
    expect(Math.max(...wrists)).toBeGreaterThan(shoulder)
    // Bàn tay đảo hướng ít nhất hai lần trong lúc tay đang giơ.
    const raised = palms.filter((_, i) => i > 30 && wrists[i]! > shoulder)
    const turns = raised.filter(
      (v, i) => i > 1 && (v - raised[i - 1]!) * (raised[i - 1]! - raised[i - 2]!) < 0,
    )
    expect(turns.length).toBeGreaterThanOrEqual(2)
    expect(flat(last)).toEqual(flat(still))
  })

  it('đứng yên hoàn toàn khi giảm chuyển động', () => {
    const tick = makeGestures(character.gesture)
    for (const time of [0, 0.4, 0.8, 5])
      expect(flat(poseArms(fit, { gesture: tick(time, 'idle', 0, true), full: true }))).toEqual(
        flat(still),
      )
  })

  it('bị ngắt giữa chừng thì tay về nghỉ liền mạch, không chào lại', () => {
    const tick = makeGestures(character.gesture)
    let time = 0
    const run = (seconds: number, phase: 'idle' | 'recording' | 'speaking') => {
      const heights: number[] = []
      for (const end = time + seconds; time < end; time += 1 / 60) {
        const joints = poseArms(fit, { gesture: tick(time, phase), full: true })
        heights.push(...joints.map(({ chain }) => chain[2]![13]!))
      }
      return heights
    }
    const shoulder = still[0]!.chain[0]![13]! - 60
    expect(Math.max(...run(0.6, 'idle'))).toBeGreaterThan(shoulder)
    run(0.1, 'speaking')
    const after = run(3, 'idle')
    for (let i = 2; i < after.length; i++)
      expect(Math.abs(after[i]! - after[i - 2]!)).toBeLessThan(260)
    expect(Math.max(...after.slice(60))).toBeLessThan(shoulder)
    expect(flat(poseArms(fit, { gesture: tick(time, 'idle'), full: true }))).toEqual(flat(still))
    // Thử giọng dừng vòng vẽ (khung tĩnh) giữa lúc chào cũng không để lại cử chỉ dở.
    const again = makeGestures(character.gesture)
    for (let i = 0; i < 36; i++) again(i / 60, 'idle')
    again(0, 'idle', 0, true)
    expect(flat(poseArms(fit, { gesture: again(0.7, 'idle'), full: true }))).toEqual(flat(still))
  })

  it('hai khuỷu tay nằm hai bên thân, đúng cao độ khuỷu trên ảnh', () => {
    const elbow = points[18]!
    still.forEach(({ chain }, i) => {
      const [x, y] = pixel(chain[1]!)
      expect(Math.sign(x)).toBe(i ? 1 : -1)
      expect(Math.abs(x)).toBeGreaterThan(80)
      expect(Math.abs(y - elbow)).toBeLessThan(45)
    })
  })
})

const mesh = (fit: { meshes: { name: string; position: Float32Array }[] }, name: string) =>
  fit.meshes.find((m) => m.name === name)!

function extent(position: Float32Array, scale: number) {
  let outer = 0
  for (let i = 0; i < position.length; i += 3)
    outer = Math.max(outer, Math.abs(position[i]! * 3200) / scale)
  return outer
}

it.each([
  // Khuỷu, cổ tay đo trên ảnh gốc (khoảng cách tới trục, cao độ).
  ['Sa Mạc', 158, 425, 141, 520],
  ['Chỉ Huy', 208, 535, 157, 622],
  ['Mầm Xanh', 160, 420, 113, 525],
])('%s gập tay trái ảnh, tay kia buông, ngón không xuyên giáp', (name, ex, ey, wx, wy) => {
  const character = collection.find((c) => c.name === name)!
  const { fit, pixel, scale } = body(character)
  const [bent, hanging] = poseArms(fit, { gesture: reduced(character), full: true })
  const elbow = pixel(bent!.chain[1]!)
  const wrist = pixel(bent!.chain[2]!)
  expect(elbow[0]).toBeCloseTo(-ex, 0)
  expect(elbow[1]).toBeCloseTo(ey, 0)
  expect(wrist[0]).toBeCloseTo(-wx, 0)
  expect(wrist[1]).toBeCloseTo(wy, 0)
  // Khuỷu mở ra ngoài cổ tay; tay kia buông với cổ tay nằm dưới khuỷu.
  const [outer, inner] = [pixel(hanging!.chain[2]!), pixel(hanging!.chain[1]!)]
  expect(outer[1] - inner[1]).toBeGreaterThan(120)
  // Mọi đốt ngón nằm trước mặt giáp hông tại cùng điểm nhìn.
  const front = ['Breastplate', 'Leg-1', 'Plate3'].map((n) => mesh(fit, n)).filter(Boolean)
  let covered = 0
  for (const joint of bent!.chain.slice(3)) {
    for (const { position } of front) {
      let depth = -Infinity
      for (let i = 0; i < position.length; i += 3) {
        const dx = position[i]! * 3200 - joint[12]!
        const dy = position[i + 1]! * 3200 - joint[13]!
        if (Math.hypot(dx, dy) < 9 * scale) depth = Math.max(depth, position[i + 2]! * 3200)
      }
      if (depth === -Infinity) continue
      covered++
      expect(joint[14]!).toBeGreaterThan(depth)
    }
  }
  expect(covered).toBeGreaterThan(0)
})

it('Samurai có ba lớp giáp mỗi bên, xếp chồng và nhô ra ngoài đùi', () => {
  const { fit, scale } = body(collection.find((c) => c.name === 'Samurai')!)
  const plates = fit.meshes.filter((m: { name: string }) => m.name.startsWith('Plate'))
  expect(plates).toHaveLength(6)
  const thigh = extent(mesh(fit, 'Leg-1').position.slice(0, 65 * 3), scale)
  for (const plate of plates) expect(extent(plate.position, scale)).toBeGreaterThan(thigh + 10)
  const depth = plates
    .slice(0, 3)
    .map((m: { position: Float32Array }) =>
      Math.max(...m.position.filter((_: number, i: number) => i % 3 === 2)),
    )
  expect(depth[2]).toBeGreaterThan(depth[1]!)
  expect(depth[1]).toBeGreaterThan(depth[0]!)
})

it('Sa Mạc có túi đeo hông và hai vạt vải rủ ra ngoài chân', () => {
  const { fit, scale } = body(collection.find((c) => c.name === 'Sa Mạc')!)
  for (const [flap, leg] of [
    ['Plate1', 'Leg-1'],
    ['Plate2', 'Leg1'],
  ] as const) {
    const cloth = mesh(fit, flap).position
    const low = Math.min(...cloth.filter((_, i) => i % 3 === 1))
    const limb = mesh(fit, leg).position.filter(
      (_, i, all) => all[i - (i % 3) + 1]! > low,
    ) as Float32Array
    expect(extent(cloth, scale)).toBeGreaterThan(extent(limb, scale) + 15)
  }
  expect(mesh(fit, 'Plate3')).toBeDefined()
})
