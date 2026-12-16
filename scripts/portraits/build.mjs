// Chạy từ gốc dự án bằng node --import tsx scripts/portraits/build.mjs (Python 3 + Pillow).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { armJoints } from '../../apps/dhcb/src/components/Companion3D/portraits/skeleton.ts'
import { makeGestures } from '../../apps/dhcb/src/components/Companion3D/portraits/gestures.ts'
import { limbs } from './limbs.mjs'
import { writer } from './glb.mjs'
import { sculpt, shoulderPlate } from './sculpt.mjs'
import { profiles } from './profiles.mjs'

const dest = 'apps/dhcb/src/components/Companion3D/portraits/assets/'
const rest = makeGestures()(0, 'idle', 0, true)
for (const profile of profiles) {
  const file = 'docs/design/companion/' + profile.source
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex')
  const jpeg = execFileSync(process.env.PYTHON || 'python3', [
    'scripts/portraits/atlas.py',
    file,
    dest + profile.id + '.jpg',
    ...profile.atlas.map(String),
  ])
  const model = writer(profile, jpeg, hash)
  sculpt(model, profile)
  for (const side of [-1, 1]) {
    const { upper, fore, hand, digits } = armJoints(side, side === 1 ? rest.left : rest.right)
    const joints = [upper, fore, hand, ...digits.flat()]
    limbs(profile, side).forEach((part, i) =>
      model.attach(
        model.mesh((['Upper', 'Fore', 'Hand'][i] ?? 'Digit' + (i - 3)) + '.' + side, part),
        0,
        joints[i],
        side,
        i,
      ),
    )
    model.attach(model.mesh('Pauldron' + side, shoulderPlate(profile, side)), 0, upper, side, 0)
  }
  const glb = model.finish()
  writeFileSync(dest + profile.id + '.glb', glb)
  console.log(profile.name, glb.length)
}
