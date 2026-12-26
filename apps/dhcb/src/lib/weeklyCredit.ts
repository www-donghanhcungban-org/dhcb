// src/lib/weeklyCredit.ts — Đọc "hôm nay đã dùng bao nhiêu lượt AI" từ SERVER (api/usage-summary.ts).
// Mọi tài khoản có trần lượt/ngày; tên tệp/hàm giữ "weekly" vì lịch sử.
//
// Không cache (số đổi mỗi lần dùng AI) — hỏi lại server khi vào trang Tiến độ.

import { getAuthHeader } from '@core/authHeader'
import { z } from 'zod'

// Không `.strict()`: server còn gửi vài trường cũ cho bản ứng dụng đã phát hành.
// Không `.strict()`: server còn gửi vài trường cũ cho bản ứng dụng đã phát hành.
const WeeklyCreditInfoSchema = z.object({
  verified: z.boolean(),
  usedToday: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  freeWeeklyCredit: z.number().int().nonnegative(),
  freeWeeklyCap: z.number().int().positive(),
})

export type WeeklyCreditInfo = z.infer<typeof WeeklyCreditInfoSchema>

/** `null` = chưa đọc được (lỗi mạng, server không xác minh được); UI hiện nút Thử lại. */
export async function fetchWeeklyCredit(): Promise<WeeklyCreditInfo | null> {
  try {
    const resp = await fetch('/api/usage-summary', { headers: getAuthHeader() })
    if (!resp.ok) return null
    const parsed = WeeklyCreditInfoSchema.safeParse(await resp.json())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
