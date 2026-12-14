import { vnDateStr } from '@dhcb/core-db/date'
import { ids } from '@dhcb/core-contracts/offers'
import { collect, classify, verify } from './scan.js'
import { directory, claimDay, readOffers, publish } from './store.js'
import { startDailyJob } from '../dailyJob.js'

export async function scanDay(key: string, dir = directory(), request = fetch, judge = classify) {
  const day = vnDateStr()
  if (!key.trim() || !(await claimDay(dir, day))) return
  const pages = await collect(request)
  const previous = await readOffers(dir)
  const keep = previous.filter((row) => !pages.has(row.id))
  const candidates = new Map([...pages].filter(([, text]) => text))
  // Không gửi hai lượt qua ranh giới ngày khi tiến trình vừa khởi động.
  if (day !== vnDateStr()) return
  try {
    const rows = candidates.size
      ? verify(candidates, await judge(candidates, key, day), new Date())
      : []
    await publish(dir, [...keep, ...rows], candidates.size ? 'verified' : 'no-candidates')
    console.info('[offers]', {
      day,
      candidates: candidates.size,
      verified: rows.length,
      unavailable: ids.length - pages.size,
      hidden: pages.size - rows.length,
    })
  } catch (error) {
    await publish(
      dir,
      previous.filter((row) => {
        const source = pages.get(row.id)
        return (
          source === undefined || (source.includes(row.benefit) && source.includes(row.condition))
        )
      }),
      'failed',
    )
    throw error
  }
}

export function startOffers() {
  // PM2 đặt NODE_APP_INSTANCE. Không tự bật khi chạy kiểm tra boot hoặc chạy dev.
  const production = process.env.NODE_ENV === 'production' && process.env.NODE_APP_INSTANCE === '0'
  if ((process.env.OFFERS_ENABLED ?? (production ? '1' : '0')) !== '1') return
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) {
    console.warn('[offers] Thiếu khóa Anthropic')
    return
  }
  return startDailyJob({
    now: () => new Date(Date.now() + 7 * 3600000),
    run: () => scanDay(key),
    onError: () => console.warn('[offers] Quét thất bại'),
  })
}
