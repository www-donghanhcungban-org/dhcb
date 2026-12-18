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

it('mỗi mẫu dùng đúng một ảnh riêng, loại ảnh đôi', () => {
  expect(collection).toHaveLength(27)
  expect(new Set(characters.map((x) => x.name)).size).toBe(characters.length)
  expect(new Set(characters.map((x) => x.model)).size).toBe(characters.length)
  const sources = collection.map((item) => {
    const id = new URL(item.model).pathname.split('/').pop()!.replace('.glb', '')
    const data = read(id + '.glb')
    expect(data.byteLength).toBeLessThan(1200000)
    const meta = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
    expect(meta.nodes[0].name).toBe(item.name)
    expect(meta.asset.extras.source).toMatch(/^\d\d_[a-z0-9_]+\.webp$/)
    expect(meta.asset.extras.source).not.toMatch(/^23_/)
    expect(meta.asset.extras.sha256).toBe(
      hash(readFileSync('docs/design/companion/' + meta.asset.extras.source)),
    )
    expect(meta.images).toHaveLength(1)
    expect(meta.images[0].uri).toBeUndefined()
    return meta.asset.extras.source
  })
  expect(sources).toEqual([
    '01_baroque_trang_vang.webp',
    '02_samurai_do_den.webp',
    '03_sinh_hoc_rung_xanh.webp',
    '04_android_chrome_tim.webp',
    '05_ve_than_dai_duong.webp',
    '06_hoc_gia_steampunk.webp',
    '07_ky_su_steampunk_dong_ho.webp',
    '08_su_ngoc_hoa_sen.webp',
    '09_pha_le_tan_sac.webp',
    '10_hiep_si_gothic_tim.webp',
    '11_giap_trang_do_vang.webp',
    '12_nu_chien_binh_sa_mac.webp',
    '13_chien_binh_dung_nham_1.webp',
    '14_chi_huy_giap_xanh_vang.webp',
    '15_android_trang_vang_xanh_ngoc.webp',
    '16_ve_than_ngan_ha.webp',
    '17_nu_than_bang_gia.webp',
    '18_ho_ve_mat_troi.webp',
    '19_chien_binh_xanh_lam_bac.webp',
    '20_chien_binh_dung_nham_2.webp',
    '21_chien_binh_xam_cam.webp',
    '22_android_synthwave.webp',
    '24_chi_huy_giap_tuyet.webp',
    '25_y_ta_cong_nghe.webp',
    '26_android_cyberpunk_neon.webp',
    '27_chien_binh_cong_nghiep_cam.webp',
    '28_ve_than_nha_kinh.webp',
  ])
})

it.each(collection)('$name có hình khối, khớp vai, tay và biểu cảm độc lập', (item) => {
  const data = read(new URL(item.model).pathname.split('/').pop()!)
  const { arm, meshes, jpeg } = loadBinary(Uint8Array.from(data).buffer)
  expect(jpeg[0]).toBe(255)
  expect(arm).toHaveLength(0)
  for (const side of [-1, 1]) {
    const mounted = meshes.filter((m) => m.socket?.side === side)
    expect(mounted).toHaveLength(19)
    expect(new Set(mounted.map((m) => m.socket?.joint)).size).toBe(18)
    expect(mounted.every((m) => m.uv.every((x) => Number.isFinite(x) && x >= 0 && x <= 1))).toBe(
      true,
    )
  }
  for (const mesh of [...arm, ...meshes]) {
    expect(mesh.position.every(Number.isFinite)).toBe(true)
    expect(mesh.normal.every(Number.isFinite)).toBe(true)
    expect(mesh.faces.every((index) => index < mesh.position.length / 3)).toBe(true)
  }
  const face = meshes.find((m) => m.name === 'Face')!
  const teeth = meshes.find((m) => m.name === 'Teeth')!
  expect(teeth.uv.every((v) => v >= 0 && v <= 1)).toBe(true)
  expect(Math.max(...teeth.uv)).toBe(1)
  const upper = (33 * 109 + 54) * 3
  const lower = upper + 109 * 3
  expect(face.position[upper + 1]).toBe(face.position[lower + 1])
  morph(face, { jawOpen: 0.65, mouthFunnel: 0.3 })
  expect(face.work[upper + 1]).toBeGreaterThan(face.work[lower + 1])
  expect(face.work[upper + 2]).toBeGreaterThan(teeth.position[32])
  morph(face, {})
  expect(face.work[upper + 1]).toBe(face.work[lower + 1])
  const depth = face.position.filter((_, i) => i % 3 === 2)
  expect(Math.max(...depth) - Math.min(...depth)).toBeGreaterThan(0.1)
  const torso = meshes.find((m) => m.name === 'Breastplate')!
  expect(Math.min(...torso.position.filter((_, i) => i % 3 === 1)) * 3200).toBeCloseTo(-1802, 1)
  expect(meshes.filter((m) => m.name.startsWith('Pauldron')).map((m) => m.socket?.side)).toEqual([
    -1, 1,
  ])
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

it('từng mẫu có quỹ đạo chào, nghe và nói riêng', () => {
  for (const phase of ['idle', 'recording', 'speaking'] as const) {
    const paths = collection.map(({ gesture }) => {
      const tick = makeGestures(gesture)
      return Array.from({ length: 61 }, (_, i) => {
        const pose = tick(i / 60, phase, 0.55, false, 0.65)
        const hand = armJoints(1, pose.left).hand
        return [hand[12], hand[13], pose.nod, pose.right.twist].map((v) => v!.toFixed(4)).join(',')
      }).join('|')
    })
    expect(new Set(paths).size).toBe(collection.length)
  }
})
