// scripts/ops-alert-test.ts — Gửi MỘT thư kiểm tới người nhận cảnh báo sự cố, để chủ dự án biết chắc
// mình nhận được. Dùng đúng cấu hình người nhận và đường gửi của cảnh báo thật.
//
//   npm run alert:test                 # gửi thật một thư cho mỗi người nhận
//   npm run alert:test -- --dry-run    # chỉ in sẽ gửi cho ai, không gửi
//
// Thoát 0 khi mọi người nhận đều được máy chủ thư chấp nhận, 1 nếu không.

import * as dotenv from 'dotenv'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { sendMailWithQuota } from '@dhcb/core-http/mailQuota'
import { opsAlertRecipients } from '../apps/server/src/api/_lib/opsAlerts.js'

/** Che bớt địa chỉ để dán kết quả đi hỏi mà không lộ email. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  return `${email.slice(0, 1)}***${email.slice(at)}`
}

export async function runAlertTest(
  recipients: string[],
  send: (mail: { to: string; subject: string; text: string }) => Promise<{ status: string }>,
  dryRun: boolean,
  print: (line: string) => void = console.log,
): Promise<number> {
  if (recipients.length === 0) {
    print('❌ Chưa có người nhận. Đặt OPS_ALERT_EMAIL, hoặc ADMIN_USER_IDS của tài khoản admin.')
    return 1
  }
  let failed = 0
  for (const to of recipients) {
    if (dryRun) {
      print(`(dry-run) sẽ gửi tới ${maskEmail(to)}`)
      continue
    }
    const { status } = await send({
      to,
      subject: '[DHCB] Thư kiểm: cảnh báo sự cố hoạt động',
      text:
        'Đây là thư kiểm do bạn tự gửi bằng lệnh npm run alert:test.\n\n' +
        'Nhận được thư này nghĩa là khi có sự cố (AI chính bị từ chối, mọi AI hỏng, vượt ngân sách AI, ' +
        'bản sao lưu quá cũ) bạn sẽ nhận được thư ở địa chỉ này. Không cần làm gì thêm.',
    })
    if (status !== 'sent') failed++
    print(`${status === 'sent' ? '✅' : '❌'} ${maskEmail(to)}: ${status}`)
  }
  if (!dryRun && failed === 0)
    print('Máy chủ thư đã nhận. Mở hộp thư (cả thư rác) để chắc chắn thư tới nơi.')
  return failed === 0 ? 0 : 1
}

async function main(): Promise<number> {
  dotenv.config({ quiet: true })
  const pool = getPgPool()
  try {
    return await runAlertTest(
      await opsAlertRecipients(pool),
      (mail) => sendMailWithQuota(mail),
      process.argv.includes('--dry-run'),
    )
  } finally {
    await pool.end()
  }
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main()
    .then((code) => process.exit(code))
    .catch((err: unknown) => {
      console.error('❌ Không gửi được thư kiểm:', err instanceof Error ? err.message : err)
      process.exit(1)
    })
}
