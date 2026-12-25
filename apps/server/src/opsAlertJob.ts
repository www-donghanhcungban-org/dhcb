// apps/server/src/opsAlertJob.ts — Nhịp mỗi phút của cảnh báo sự cố, chạy ở MỌI tiến trình trong cụm.
// Mỗi nhịp: ghi số đếm lượt gọi AI của chính tiến trình này xuống CSDL, rồi thử giành lượt kiểm
// (`runOpsAlertCheck` tự lo để chỉ một tiến trình kiểm mỗi 5 phút). Lỗi chỉ vào nhật ký.

export interface OpsAlertJobOptions {
  readonly flush: () => Promise<void>
  readonly check: () => Promise<{ mail: string; open: readonly string[] } | null>
  readonly log?: (message: string) => void
  readonly intervalMs?: number
}

const DEFAULT_INTERVAL_MS = 60_000

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function startOpsAlertJob(options: OpsAlertJobOptions): { stop: () => void } {
  const log = options.log ?? ((message: string) => console.error(`[ops-alert] ${message}`))
  let running = false
  let lastMessage = ''
  // Cùng một lỗi lặp lại mỗi phút thì chỉ ghi lần đầu, tới khi có thay đổi.
  const report = (message: string) => {
    if (message && message !== lastMessage) log(message)
    lastMessage = message
  }

  const tick = async () => {
    if (running) return
    running = true
    // Ghi số đếm hỏng thì vẫn phải kiểm: các nguồn còn lại (khoá, bản sao lưu, chi phí) vẫn đọc được.
    let flushed = true
    try {
      await options.flush()
    } catch (err) {
      flushed = false
      report(`không ghi được số đếm lượt gọi AI: ${messageOf(err)}`)
    }
    try {
      const result = await options.check()
      if (!result) return
      if (result.mail === 'failed')
        report(`gửi thư cảnh báo hỏng, sẽ thử lại (đang mở: ${result.open.join(', ')})`)
      else if (result.mail === 'no_recipient')
        report('có cảnh báo nhưng CHƯA có người nhận: đặt OPS_ALERT_EMAIL hoặc ADMIN_USER_IDS')
      else if (result.mail !== 'waiting' && flushed) report('')
    } catch (err) {
      report(`lượt kiểm lỗi: ${messageOf(err)}`)
    } finally {
      running = false
    }
  }

  const timer = setInterval(() => void tick(), options.intervalMs ?? DEFAULT_INTERVAL_MS)
  timer.unref()
  return { stop: () => clearInterval(timer) }
}
