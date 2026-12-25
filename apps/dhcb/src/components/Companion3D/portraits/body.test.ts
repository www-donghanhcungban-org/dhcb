import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { collection } from './characters'
import { loadBinary } from './renderer.mjs'
import { bodyProfile, fitArm, fitBody, mirrors } from './body.mjs'
import { armJoints, point, upperLength, foreLength } from './skeleton'
import { makeGestures } from './gestures'

it.each(collection)(
  '$name giữ tỷ lệ ảnh gốc khi đổi khung, khớp tay nối liền khi nói',
  (character) => {
    const data = readFileSync(
      'apps/dhcb/src/components/Companion3D/portraits/assets/' +
        new URL(character.model).pathname.split('/').pop(),
    )
    const model = loadBinary(Uint8Array.from(data).buffer)
    const profile = bodyProfile(character.name)
    const source = readFileSync('docs/design/companion/' + profile.source)
    // Kích thước gốc trong tiêu đề VP8 của bộ ảnh.
    expect(source.toString('ascii', 12, 16)).toBe('VP8 ')
    const w = source.readUInt16LE(26) & 0x3fff
    const h = source.readUInt16LE(28) & 0x3fff
    const fit = fitBody(model, profile, w, h)
    const [cx, top, , , , , chin] = profile.points
    const pixel = (chin - top) / 710
    const mesh = (name: string) => fit.meshes.find((m: { name: string }) => m.name === name)!
    for (const name of ['Face', 'Breastplate', 'Leg-1', 'Leg1', 'Socket-1', 'Socket1']) {
      const { position, uv, faces } = mesh(name)
      expect(Math.max(...faces)).toBeLessThan(position.length / 3)
      let error = 0
      for (let i = 0; i < position.length / 3; i++) {
        const x = cx + position[i * 3] * 3200 * pixel
        const y = top + (465 - position[i * 3 + 1] * 3200) * pixel
        // Vùng hông bị bàn tay che trong ảnh lấy hoa văn đối xứng từ bên kia.
        const side = Math.sign(x - cx)
        const mirrored = mirrors[profile.id]
        const hidden =
          mirrored && side === mirrored[0] && y > mirrored[1] - 0.01 && y < mirrored[2] + 0.01
        if (hidden && name !== 'Face') {
          expect(Math.abs(uv[2 * i] * w - cx)).toBeLessThan(170)
          continue
        }
        error = Math.max(error, Math.abs(x - uv[2 * i] * w), Math.abs(y - uv[2 * i + 1] * h))
      }
      expect(error, name).toBeLessThan(0.01)
    }
    expect(fit.meshes.some((m: { name: string }) => m.name === 'Scene')).toBe(false)
    for (const side of [-1, 1]) {
      const arm = fit.meshes.filter((m: { socket?: { side: number } }) => m.socket?.side === side)
      expect(arm).toHaveLength(19)
    }
    for (const [width, height] of [
      [800, 800],
      [390, 580],
      [1440, 900],
    ] as const) {
      for (const full of [true, false]) {
        const [sx, sy, , dy] = fit.view(width, height, full)
        expect(sx * width).toBeCloseTo(sy * height, 8)
        if (full)
          for (const name of ['Face', 'Leg1', 'Leg-1']) {
            const { position } = mesh(name)
            let extent = 0
            for (let i = 0; i < position.length; i += 3)
              extent = Math.max(
                extent,
                Math.abs(position[i] * 3200 * sx),
                Math.abs((position[i + 1] * 3200 + dy) * sy),
              )
            expect(extent).toBeLessThan(1)
          }
      }
    }
    const tick = makeGestures(character.gesture)
    for (let i = 0; i < 80; i++) {
      const pose = tick(i / 30, i < 30 ? 'thinking' : 'speaking')
      const { upper, fore, hand, digits } = armJoints(1, pose.left)
      fitArm(fit, 1, [upper, fore, hand, ...digits.flat()])
      for (const [joint, length, next] of [
        [upper, upperLength, fore],
        [fore, foreLength, hand],
      ] as const) {
        point(joint, 0, length).forEach((v, k) => expect(v).toBeCloseTo(next[12 + k]!, 3))
      }
    }
  },
)
