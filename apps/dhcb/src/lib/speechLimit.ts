// Giọng AI mới tạo tính vào trần lượt. Hết lượt thì app chuyển sang giọng trình duyệt — phải nói rõ lý do.
import { laBaoHetLuot } from './friendlyError'

export const SPEECH_LIMIT_EVENT = 'dhcb:speech-limit'

/** `true` = 429 này là hết lượt trong ngày (đã phát sự kiện); thử lại vô ích. */
export async function announceSpeechLimit(res: Response, target: EventTarget): Promise<boolean> {
  try {
    const body = (await res.clone().json()) as { error?: unknown } | null
    const message = body?.error
    if (typeof message !== 'string' || !laBaoHetLuot(message)) return false
    target.dispatchEvent(new CustomEvent(SPEECH_LIMIT_EVENT, { detail: message }))
    return true
  } catch {
    return false
  }
}
