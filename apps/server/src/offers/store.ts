import { z } from 'zod'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { currentOffers, snapshotSchema, type Offer } from '@dhcb/core-contracts/offers'

export function directory() {
  return process.env.OFFERS_DIR || join(process.cwd(), '.dhcb-offers')
}
const outcome = z.enum(['verified', 'no-candidates', 'failed'])
const report = z.object({ rows: snapshotSchema, at: z.iso.datetime(), state: outcome })
export async function readReport(dir = directory(), now = Date.now()) {
  try {
    const raw: unknown = JSON.parse(await readFile(join(dir, 'public.json'), 'utf8'))
    if (Array.isArray(raw))
      return { rows: currentOffers(snapshotSchema.parse(raw), now), status: 'legacy' }
    const data = report.parse(raw)
    return { rows: currentOffers(data.rows, now), status: data.state + ' ' + data.at }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { rows: [], status: 'pending' }
    throw error
  }
}
export async function readOffers(dir = directory(), now = Date.now()) {
  return (await readReport(dir, now)).rows
}
export async function publish(
  dir: string,
  rows: Offer[],
  state: z.infer<typeof outcome> = 'verified',
) {
  const tmp = join(dir, 'next-' + crypto.randomUUID())
  await writeFile(
    tmp,
    JSON.stringify(report.parse({ rows, state, at: new Date().toISOString() })),
    { mode: 0o600 },
  )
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
