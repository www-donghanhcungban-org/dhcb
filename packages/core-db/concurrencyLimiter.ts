// api/_lib/concurrencyLimiter.ts — Giới hạn số lượt gọi ĐANG BAY đồng thời tới 1 nhà cung cấp
// AI/STT/TTS (Anthropic/Groq/Gemini/Google TTS/OpenAI STT...), chuẩn bị cho scale 100k-1M
// (xem docs/research/kien-truc-va-ha-tang.md (mục [4])). KHÔNG phải hàng đợi (BullMQ) — request
// vẫn đồng bộ chờ trả lời như cũ, chỉ CHỜ TỚI LƯỢT trước khi thật sự gọi ra ngoài nếu đã đạt
// giới hạn, tránh dồn quá nhiều kết nối cùng lúc làm nhà cung cấp trả 429/lỗi rate limit của họ.
//
// Giới hạn theo TỪNG TIẾN TRÌNH Node (không phải toàn cụm) — chạy N tiến trình (cluster mode)
// thì tổng giới hạn thật = N × giới hạn cấu hình. Tính vào khi đặt số.
//
// Chỉ STT trên production có giới hạn mặc định. Đặt 0 để tắt.

const inFlight = new Map<string, number>()
const waiters = new Map<string, Array<() => void>>()

function envLimit(key: string): number | null {
  const configured = process.env[`AI_CONCURRENCY_${key.toUpperCase()}`]
  if (configured === undefined && key === 'stt' && process.env.NODE_ENV === 'production') return 8
  const v = Number(configured)
  return Number.isFinite(v) && v > 0 ? v : null
}

/**
 * Chạy `fn()` sau khi đảm bảo không vượt quá giới hạn concurrency cấu hình cho `key`
 * (vd 'anthropic', 'groq', 'gemini', 'google-tts', 'stt').
 */
export async function withConcurrencyLimit<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const limit = envLimit(key)
  if (limit === null) return fn()

  while ((inFlight.get(key) ?? 0) >= limit) {
    await new Promise<void>((resolve) => {
      const list = waiters.get(key) ?? []
      list.push(resolve)
      waiters.set(key, list)
    })
  }

  inFlight.set(key, (inFlight.get(key) ?? 0) + 1)
  try {
    return await fn()
  } finally {
    inFlight.set(key, (inFlight.get(key) ?? 0) - 1)
    const list = waiters.get(key)
    const next = list?.shift()
    if (next) next()
  }
}
