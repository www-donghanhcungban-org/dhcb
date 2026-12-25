// apps/server/src/opsAlertJob.ts — Nhịp mỗi phút của cảnh báo sự cố, chạy ở MỌI tiến trình trong cụm.
// Mỗi nhịp: ghi số đếm lượt gọi AI của chính tiến trình này xuống CSDL, rồi thử giành lượt kiểm
// (`runOpsAlertCheck` tự lo để chỉ một tiến trình kiểm mỗi 5 phút). Lỗi chỉ vào nhật ký.

export interface OpsAlertJobOptions {
  readonly flush: () => Promise<void>
  readonly check: () => Promise<{ mail: string; open: readonly string[] } | null>
  readonly log?: (message: string) => void
  readonly intervalMs?: number
}

export interface OpsAlertJob {
  /** Dừng nhịp ngay, chờ nhịp đang chạy xong rồi ghi nốt số đếm. Không ném; gọi lại được. */
  readonly stop: () => Promise<unknown>
}

const DEFAULT_INTERVAL_MS = 60_000

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function startOpsAlertJob(options: OpsAlertJobOptions): OpsAlertJob {
  const log = options.log ?? ((message: string) => console.error(`[ops-alert] ${message}`))
  let current: Promise<void> | null = null
  let stopping: Promise<unknown> = Promise.resolve()
  // Cùng một lỗi lặp lại mỗi phút thì chỉ ghi lần đầu, tới khi có thay đổi. Nhớ riêng từng việc: CSDL
  // chết làm cả hai việc cùng lỗi, nhớ chung thì hai câu đè nhau và ghi lại mỗi phút.
  const lastMessage = { flush: '', check: '' }
  const reporter = (source: keyof typeof lastMessage) => (message: string) => {
    if (message && message !== lastMessage[source]) log(message)
    lastMessage[source] = message
  }

  const flush = async () => {
    const report = reporter('flush')
    try {
      await options.flush()
      report('')
    } catch (err) {
      report(`không ghi được số đếm lượt gọi AI: ${messageOf(err)}`)
    }
  }

  const check = async () => {
    const report = reporter('check')
    try {
      const result = await options.check()
      if (!result) return
      if (result.mail === 'failed')
        report(`gửi thư cảnh báo hỏng, sẽ thử lại (đang mở: ${result.open.join(', ')})`)
      else if (result.mail === 'no_recipient')
        report('có cảnh báo nhưng CHƯA có người nhận: đặt OPS_ALERT_EMAIL hoặc ADMIN_USER_IDS')
      else if (result.mail !== 'waiting') report('')
    } catch (err) {
      report(`lượt kiểm lỗi: ${messageOf(err)}`)
    }
  }

  // Ghi số đếm hỏng thì vẫn phải kiểm: các nguồn còn lại (khoá, bản sao lưu, chi phí) vẫn đọc được.
  const tick = () => {
    current ??= flush()
      .then(check)
      .finally(() => (current = null))
  }

  const timer = setInterval(tick, options.intervalMs ?? DEFAULT_INTERVAL_MS)
  timer.unref()
  return {
    // Nối tiếp nhau: lần gọi sau chờ lần ghi đang dở, để nơi gọi không thoát tiến trình giữa chừng.
    stop: () => {
      clearInterval(timer)
      stopping = stopping.then(() => current).then(flush)
      return stopping
    },
  }
}
