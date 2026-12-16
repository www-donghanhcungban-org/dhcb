import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { collection, characters } from './characters'
import { loadBinary, morph } from './renderer.mjs'
import { makeGestures } from './gestures'
import { armJoints } from './skeleton'

const read = (path: string) =>
  readFileSync('apps/dhcb/src/components/Companion3D/portraits/assets/' + path)
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

it('mỗi mẫu dùng đúng một ảnh riêng, loại ảnh đôi và bản giáp cam nhỏ', () => {
  expect(collection).toHaveLength(10)
  expect(new Set(characters.map((x) => x.name)).size).toBe(characters.length)
  expect(new Set(characters.map((x) => x.model)).size).toBe(characters.length)
  const sources = collection.map((item) => {
    const id = new URL(item.model).pathname.split('/').pop()!.replace('.glb', '')
    const data = read(id + '.glb')
    expect(data.byteLength).toBeLessThan(1200000)
    const meta = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
    expect(meta.nodes[0].name).toBe(item.name)
    expect(meta.asset.extras.source).toBe(id + '.webp')
    expect(meta.asset.extras.sha256).toBe(
      hash(readFileSync('docs/design/companion/' + id + '.webp')),
    )
    expect(meta.images).toHaveLength(1)
    expect(meta.images[0].uri).toBeUndefined()
    return id
  })
  expect(sources.sort()).toEqual([
    'bang',
    'cat',
    'la',
    'lua',
    'neon',
    'ngoc',
    'phong',
    'son',
    'thep',
    'tim',
  ])
})

it.each(collection)('$name có hình khối, khớp vai, tay và biểu cảm độc lập', (item) => {
  const data = read(new URL(item.model).pathname.split('/').pop()!)
  const { arm, meshes, jpeg } = loadBinary(Uint8Array.from(data).buffer)
  expect(jpeg[0]).toBe(255)
  expect(arm).toHaveLength(18)
  for (const mesh of [...arm, ...meshes]) {
    expect(mesh.position.every(Number.isFinite)).toBe(true)
    expect(mesh.normal.every(Number.isFinite)).toBe(true)
    expect(mesh.faces.every((index) => index < mesh.position.length / 3)).toBe(true)
  }
  const face = meshes.find((m) => m.name === 'Face')!
  const depth = face.position.filter((_, i) => i % 3 === 2)
  expect(Math.max(...depth) - Math.min(...depth)).toBeGreaterThan(0.1)
  const torso = meshes.find((m) => m.name === 'Breastplate')!
  expect(Math.min(...torso.position.filter((_, i) => i % 3 === 1)) * 3200).toBeCloseTo(-1802, 1)
  expect(meshes.filter((m) => m.socket?.joint === 0).map((m) => m.socket?.side)).toEqual([-1, 1])
  for (const key of [
    'jawOpen',
    'eyeBlinkRight',
    'eyeBlinkLeft',
    'mouthSmile',
    'mouthFunnel',
    'lookLeft',
    'browUp',
  ]) {
    morph(face, { [key]: 1 })
    expect(face.work.some((v, i) => v !== face.position[i])).toBe(true)
    morph(face, {})
    expect(face.work.every((v, i) => v === face.position[i])).toBe(true)
  }
  const tick = makeGestures(item.gesture)
  let pose = tick(0, 'idle')
  for (let i = 1; i <= 30; i++) pose = tick(i / 30, 'idle')
  const left = armJoints(1, pose.left).hand[13]!
  const right = armJoints(-1, pose.right).hand[13]!
  expect(item.gesture.leftHanded ? left - right : right - left).toBeGreaterThan(400)
  const frozen = tick(0, 'speaking', 1, true)
  expect(frozen).toEqual(makeGestures()(0, 'idle', 0, true))
})
