import { z } from 'zod'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  currentOffers,
  guidesSchema,
  snapshotSchema,
  type Guide,
  type Offer,
} from '@dhcb/core-contracts/offers'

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

// ── Hướng dẫn đăng ký: guides.json (ghi nguyên tử như public.json) ───────────────────────────────
export async function readGuides(dir = directory()): Promise<Guide[]> {
  try {
    return guidesSchema.parse(JSON.parse(await readFile(join(dir, 'guides.json'), 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}
export async function publishGuides(dir: string, guides: Guide[]) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const tmp = join(dir, 'next-' + crypto.randomUUID())
  await writeFile(tmp, JSON.stringify(guidesSchema.parse(guides)), { mode: 0o600 })
  await rename(tmp, join(dir, 'guides.json'))
}
// Khoá viết hướng dẫn theo CỬA SỔ 45 phút: tên tệp mang số cửa sổ (`guides-<n>.lock`) và chỉ được tạo
// bằng cờ `wx` (nguyên tử), nên KHÔNG có bước "kiểm tra tuổi rồi ghi đè" (TOCTOU — CodeQL
// js/file-system-race). Tiến trình bị kill giữa chừng (deploy, reload PM2) để lại khoá thì nó tự hết
// hiệu lực khi sang cửa sổ sau; khoá của cửa sổ cũ bị xoá theo TÊN (không cần đọc trạng thái).
// Trả về số cửa sổ để nhả đúng khoá, hoặc null nếu cửa sổ này đã có tiến trình khác giữ.
export const guideWindowMs = 45 * 60000
export async function claimGuides(dir: string, now = Date.now()) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const window = Math.floor(now / guideWindowMs)
  for (const name of await readdir(dir)) {
    const old = /^guides-(\d+)\.lock$/.exec(name)
    if (old && Number(old[1]) < window) await unlink(join(dir, name)).catch(() => undefined)
  }
  try {
    await writeFile(join(dir, 'guides-' + window + '.lock'), '', { flag: 'wx' })
    return window
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return null
    throw error
  }
}
export async function releaseGuides(dir: string, window: number) {
  await unlink(join(dir, 'guides-' + window + '.lock')).catch(() => undefined)
}
