import { vnDateStr } from '@dhcb/core-db/date'
import { ids } from '@dhcb/core-contracts/offers'
import { collect, classify, verify } from './scan.js'
import { directory, claimDay, claimGuides, releaseGuides, readOffers, publish } from './store.js'
import { buildGuides, writeGuide } from './guide.js'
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

// Giai đoạn viết hướng dẫn đăng ký cho các ưu đãi đang hiển thị. Độc lập với khóa quét theo ngày:
// khởi động lại giữa chừng thì lần sau viết tiếp phần còn thiếu (bản đã có được giữ theo `fresh`).
// KHÔNG BAO GIỜ ném lỗi — hướng dẫn hỏng không được làm hỏng danh sách ưu đãi.
export async function guideDay(
  key: string,
  dir = directory(),
  request = fetch,
  write = writeGuide,
) {
  try {
    const offers = await readOffers(dir)
    if (!key.trim() || !offers.length) return
    const window = await claimGuides(dir)
    if (window === null) return
    try {
      const result = await buildGuides(offers, dir, key, vnDateStr(), request, write)
      console.info('[offers] guides', result)
    } finally {
      await releaseGuides(dir, window)
    }
  } catch {
    console.warn('[offers] Viết hướng dẫn thất bại')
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
    run: async () => {
      try {
        await scanDay(key)
      } finally {
        await guideDay(key)
      }
    },
    onError: () => console.warn('[offers] Quét thất bại'),
  })
}
