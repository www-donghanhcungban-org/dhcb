import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { currentOffers, snapshotSchema, type Offer } from '@dhcb/core-contracts/offers'

export function directory() {
  return process.env.OFFERS_DIR || join(process.cwd(), '.dhcb-offers')
}
export async function readOffers(dir = directory(), now = Date.now()) {
  try {
    return currentOffers(
      snapshotSchema.parse(JSON.parse(await readFile(join(dir, 'public.json'), 'utf8'))),
      now,
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}
export async function publish(dir: string, rows: Offer[]) {
  const tmp = join(dir, 'next-' + crypto.randomUUID())
  await writeFile(tmp, JSON.stringify(snapshotSchema.parse(rows)), { mode: 0o600 })
  await rename(tmp, join(dir, 'public.json'))
}
export async function claimDay(dir: string, day: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  try {
    await writeFile(join(dir, day + '.lock'), '', { flag: 'wx' })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  }
}
