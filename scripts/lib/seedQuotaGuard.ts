// scripts/lib/seedQuotaGuard.ts
// Chống 429 khi seed bằng API có hạn mức thấp (gói miễn phí Gemini TTS: 100 lệnh/ngày/model và giới
// hạn theo phút). Hàm thuần, tiêm đồng hồ/sleep để test được mà không đụng mạng.

/** Đọc số lệnh gọi tối đa mỗi lần chạy: không đặt = không giới hạn; phải là số nguyên dương. */
export function parseMaxCalls(raw: string | undefined): number {
  if (raw === undefined || raw === '') return Infinity
  if (!/^\d+$/.test(raw)) throw new Error(`SEED_MAX_CALLS/--max-calls không hợp lệ: ${raw}`)
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new Error(`SEED_MAX_CALLS/--max-calls không hợp lệ: ${raw}`)
  }
  return n
}

/** Giãn nhịp: mỗi lệnh gọi cách lệnh trước ít nhất `minIntervalMs` (tính từ lúc BẮT ĐẦU lệnh trước). */
export class CallPacer {
  private lastStart = -Infinity
  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** Gọi ngay trước mỗi lệnh API thật: chờ nếu chưa đủ khoảng cách, rồi ghi nhận mốc mới. */
  async beforeCall(): Promise<void> {
    const wait = this.lastStart + this.minIntervalMs - this.now()
    if (wait > 0) await this.sleep(wait)
    this.lastStart = this.now()
  }
}

/** Đổi số giây chờ thành chữ dễ đọc ("18 giờ 45 phút", "3 phút"). */
export function formatWait(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.round((total % 3600) / 60)
  if (h > 0) return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`
  if (total < 60) return `${total} giây`
  return `${m} phút`
}
