// Chạy từ gốc dự án bằng node --import tsx scripts/portraits/build.mjs (ImageMagick 7).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { armJoints } from '../../apps/dhcb/src/components/Companion3D/portraits/skeleton.ts'
import { makeGestures } from '../../apps/dhcb/src/components/Companion3D/portraits/gestures.ts'
import { buildArm } from '../../apps/dhcb/src/components/Companion3D/portraits/armor.ts'
import { writer } from './glb.mjs'
import { sculpt, shoulderPlate } from './sculpt.mjs'
import { profiles } from './profiles.mjs'

const dest = 'apps/dhcb/src/components/Companion3D/portraits/assets/'
const rest = makeGestures()(0, 'idle', 0, true)
const rgb = (hex) => Array.from(Buffer.from(hex, 'hex'), (v) => v / 255)
for (const profile of profiles) {
  const file = 'docs/design/companion/' + profile.id + '.webp'
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex')
  const jpeg = execFileSync('magick', [
    file,
    '-resize',
    '1536x2048',
    '-crop',
    '1024x1024+256+64',
    '+repage',
    '-strip',
    '-quality',
    '92',
    'jpeg:-',
  ])
  const model = writer(profile, jpeg, hash)
  sculpt(model, profile)
  const colors = profile.colors.map(rgb)
  const arm = buildArm([...colors[0], 0], [...colors[1], 0], [...colors[2], 1])
  const ids = arm.map((part, joint) => {
    const { position } = part
    const width = profile.body[4] / 180
    if (joint === 1)
      for (let i = 0; i < position.length; i += 3) {
        position[i] *= width
        position[i + 2] *= width
      }
    return model.mesh(['Upper', 'Fore', 'Hand'][joint] ?? 'Digit' + (joint - 3), part, 4)
  })
  for (const side of [-1, 1]) {
    const { upper, fore, hand, digits } = armJoints(side, side === 1 ? rest.left : rest.right)
    const joints = [upper, fore, hand, ...digits.flat()]
    ids.forEach((id, i) => model.attach(id, 0, joints[i], side, i))
    model.attach(model.mesh('Pauldron' + side, shoulderPlate(profile, side)), 0, upper, side, 0)
  }
  const glb = model.finish()
  writeFileSync(dest + profile.id + '.glb', glb)
  console.log(profile.name, glb.length)
}
