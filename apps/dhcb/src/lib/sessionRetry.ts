// lib/sessionRetry.ts — hẹn hỏi lại phiên khi máy chủ chưa trả lời được là ai đang đăng nhập.
//
// AuthProvider lúc đó giữ người đang dùng, nên phải hỏi lại sớm: phiên có thể đã là của người khác. Nhưng
// `/api/auth` chỉ nhận 10 lượt mỗi phút cho một IP, dùng chung với đăng nhập và đăng xuất. Vì vậy nhịp hỏi giãn
// gấp đôi mỗi lần (5, 10, 20… giây, trần 5 phút), trang đang ẩn thì chờ, và chỉ một lần hỏi mỗi lúc.
import { onSessionChange } from '@core/sessionEpoch'

const FIRST_MS = 5_000
const LAST_MS = 5 * 60_000
const ONLINE_GAP_MS = 10_000 // mạng chập chờn sinh nhiều sự kiện `online`

// Không dùng Date.now(): đồng hồ máy bị chỉnh lùi thì hẹn không bao giờ tới.
const now = () => performance.now()

export function createSessionRetry() {
  let ask: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let unanswered = false
  let wait = FIRST_MS
  let failedAt = 0
  let dueAt = Infinity // Infinity: không có hẹn, hoặc đang chờ trả lời

  function askIfDue(): void {
    if (dueAt === Infinity || document.hidden) return
    if (now() >= dueAt) ask?.()
    else schedule(dueAt) // hẹn nổ sớm, hoặc mở lại trang trước giờ
  }
  function schedule(at: number): void {
    clearTimeout(timer)
    dueAt = at
    if (now() >= at) askIfDue()
    else timer = setTimeout(askIfDue, at - now())
  }
  /** Bắt đầu một lần gọi máy chủ (của ai cũng vậy): bỏ hẹn, chờ kết quả. */
  function asking(): void {
    clearTimeout(timer)
    dueAt = Infinity
  }
  /** Bắt đầu hỏi là ai: có bị lần gọi khác chen ngang thì vẫn là chưa biết. */
  function askingWho(): void {
    asking()
    unanswered = true
  }
  /** Đã biết là ai, hoặc phiên vừa kết thúc. */
  function stop(): void {
    asking()
    unanswered = false
    wait = FIRST_MS
  }
  /** Lần hỏi vừa rồi hỏng. */
  function again(): void {
    if (!ask) return
    unanswered = true
    failedAt = now()
    schedule(failedAt + wait)
    wait = Math.min(wait * 2, LAST_MS)
  }
  function onOnline(): void {
    if (dueAt !== Infinity) schedule(Math.min(dueAt, failedAt + ONLINE_GAP_MS))
  }

  return {
    asking,
    askingWho,
    stop,
    again,
    /** Một lần hỏi khác chen ngang rồi hỏng: vẫn chưa biết là ai thì hẹn tiếp. */
    resume: () => {
      if (unanswered) again()
    },
    /** Bắt đầu nghe sự kiện của trang; trả về hàm dừng hẳn. */
    start(run: () => void): () => void {
      ask = run
      const offSession = onSessionChange(stop)
      window.addEventListener('online', onOnline)
      document.addEventListener('visibilitychange', askIfDue)
      return () => {
        ask = null
        stop()
        offSession()
        window.removeEventListener('online', onOnline)
        document.removeEventListener('visibilitychange', askIfDue)
      }
    },
  }
}
