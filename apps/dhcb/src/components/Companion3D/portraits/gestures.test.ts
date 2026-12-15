import { expect, it } from 'vitest'
import { makeGestures } from './gestures'
import { armJoints, point, upperLength, foreLength } from './skeleton'
import { buildArmor } from './armor'
import { camera } from './renderer.mjs'
import { characters } from './characters'

it('vẫy chào một lần, nghỉ và phản ứng khác nhau khi nghe, nghĩ và nói', () => {
  const tick = makeGestures()
  function at(end: number, phase: Parameters<typeof tick>[1]) {
    let pose = tick(end - 0.48, phase)
    for (let i = 1; i <= 24; i++) pose = tick(end - 0.48 + i / 50, phase)
    return pose
  }
  tick(0, 'idle')
  const hello = at(1, 'idle')
  const rest = at(3, 'idle')
  const wrist = (pose: typeof rest) => armJoints(-1, pose.right).hand[13]!
  expect(wrist(hello)).toBeGreaterThan(wrist(rest) + 400)
  expect(hello.right.spread).toBeGreaterThan(rest.right.spread)
  expect(wrist(at(6, 'idle'))).toBeCloseTo(wrist(rest), -2)
  const listening = at(7, 'recording')
  const thinking = at(8, 'thinking')
  expect(wrist(listening)).toBeGreaterThan(wrist(rest) + 100)
  expect(wrist(thinking)).toBeGreaterThan(wrist(listening) + 100)
  expect(thinking.right.indexCurl).toBeLessThan(thinking.right.curl)
  const speech = at(9, 'speaking')
  expect(speech.right.twist).toBeLessThan(rest.right.twist)
  const next = tick(9.016, 'idle')
  expect(Math.abs(wrist(speech) - wrist(next))).toBeLessThan(55)
  expect(wrist(at(11, 'idle'))).toBeCloseTo(wrist(rest), -2)
})

it('giảm chuyển động trả về tư thế nghỉ cố định kể cả khi vừa ngắt lời', () => {
  const tick = makeGestures()
  tick(0, 'speaking', 1)
  tick(0.5, 'speaking', 1)
  expect(tick(0, 'recording', 0, true)).toEqual(makeGestures()(0, 'idle', 0, true))
})

it('nhấn theo âm thanh, hạ tay khi lặng, vẫn diễn đạt khi thiếu dữ liệu âm thanh', () => {
  const sample = (onset: number, energy?: number) => {
    const tick = makeGestures()
    for (let i = 0; i < 60; i++) tick(i / 60, 'speaking', onset, false, energy)
    return tick(1, 'speaking', onset, false, energy)
  }
  const normal = sample(0, 0.5)
  expect(sample(1, 0.7).right.elevation).toBeGreaterThan(normal.right.elevation)
  expect(sample(0, 0).right.elevation).toBeLessThan(0)
  expect(sample(0)).toEqual(normal)
})

it.each(characters)(
  '$name có thắt lưng, hai cánh tay dùng chung lưới với 5 ngón, 3 đốt mỗi ngón',
  ({ name }) => {
    const { torso, arm } = buildArmor(name)
    const heights = torso.position.filter((_, i) => i % 3 === 1)
    expect(Math.min(...heights)).toBeLessThan(-1750)
    expect(Math.max(...heights)).toBeGreaterThan(-733)
    expect(arm).toHaveLength(3 + 5 * 3)
    for (const m of [torso, ...arm]) {
      expect(m.position.every(Number.isFinite) && m.normal.every(Number.isFinite)).toBe(true)
      expect(m.faces.length).toBeGreaterThan(0)
      expect(Math.max(...m.faces)).toBeLessThan(m.position.length / 3)
      expect(m.metal.length / 4).toBe(m.position.length / 3)
    }
  },
)

it('giữ mọi đỉnh hai tay trong khung qua cả chuỗi cử chỉ và khi ngắt lời', () => {
  const tick = makeGestures()
  const { arm } = buildArmor('An')
  const [sx, sy, dx, dy] = camera(800, 800)
  let extent = 0
  for (let i = 0; i < 300; i++) {
    const time = i / 20
    const phase =
      time < 2.5
        ? 'idle'
        : time < 3
          ? 'recording'
          : time < 4
            ? 'thinking'
            : time < 14
              ? 'speaking'
              : i % 3 === 0
                ? 'recording'
                : 'idle'
    const pose = tick(time, phase, Math.max(0, Math.sin(time * 7)))
    const angle = pose.lean * 0.55
    for (const side of [-1, 1] as const) {
      const { upper, fore, hand, digits } = armJoints(side, side === -1 ? pose.right : pose.left)
      if (i === 0) {
        expect(digits).toHaveLength(5)
        expect(digits.every((finger) => finger.length === 3)).toBe(true)
        for (const [joint, length, next] of [
          [upper, upperLength, fore],
          [fore, foreLength, hand],
        ] as const)
          point(joint, 0, length).forEach((v, k) => expect(v).toBeCloseTo(next[12 + k]!, 3))
      }
      const joints = [upper, fore, hand, ...digits.flat()]
      arm.forEach(({ position: p }, j) => {
        const m = joints[j]!
        for (let k = 0; k < p.length; k += 3) {
          const [x, y, z] = point(m, p[k]!, p[k + 1]!, p[k + 2]!)
          const u = x * Math.cos(angle) - (y + 1650) * Math.sin(angle) + dx
          const v = x * Math.sin(angle) + (y + 1650) * Math.cos(angle) - 1650 + dy
          extent = Math.max(extent, Math.abs(u * sx), Math.abs(v * sy), Math.abs(z / 2000))
        }
      })
    }
  }
  // Chừa biên cho hơi thở và độ lắc nhẹ của thân.
  expect(extent).toBeLessThan(0.97)
})
