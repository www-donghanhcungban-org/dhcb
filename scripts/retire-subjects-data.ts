// scripts/retire-subjects-data.ts — Dọn dữ liệu MÁY CHỦ của bốn môn Toán/Lí/Hoá/Sinh đã gỡ (S5,
// docs/specs/2026-12-17-go-bo-bon-mon.md). MẶC ĐỊNH CHỈ ĐỌC (chạy khô): in số lượng sẽ động tới.
//
// Chạy khô:   npm run retire:subjects
// Chạy thật:  npm run retire:subjects -- --apply --yes --backup-verified [--batch=200]
//
// Tự động (cuối `scripts/deploy.sh`): `npm run retire:subjects -- --auto` — tự `pg_dump` sáu bảng
// sắp sửa, kiểm file đọc được, rồi dọn; không còn gì để dọn thì không làm gì.
// Chạy tay cần CẢ BA cờ. `--backup-verified` = bạn đã `pg_dump` và đã THỬ PHỤC HỒI vào DB trống
// (xem docs/research/2026-12-17-kiem-ke-go-bon-mon.md).
// Người được mời đang chờ thưởng mà còn bằng chứng STEM đạt được GIỮ NGUYÊN.
// Kết nối: RETIRE_DATABASE_URL (ưu tiên) hoặc DATABASE_URL. Không in định danh người dùng.
import * as dotenv from 'dotenv'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from 'pg'
import { backupTargetTables } from './lib/retireBackup.js'
import { apply, scan, type ScanReport } from './lib/retireSubjectsData.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: path.join(ROOT, '.env') })

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`)
}

function printReport(title: string, r: ScanReport): void {
  console.log(`\n${title}`)
  console.log(`  bằng chứng sẽ xoá        ${r.evidence}`)
  console.log(`  trạng thái sẽ xoá        ${r.state}`)
  console.log(`  lượt duyệt bài sẽ xoá    ${r.reviews}`)
  console.log(`  nháp scratchpad sẽ xoá   ${r.scratchpad}`)
  console.log(`  ý định hỗn hợp sẽ sửa    ${r.intentMixed}`)
  console.log(`  ý định chỉ-môn-cũ xoá    ${r.intentOnly}`)
  console.log(`  thẻ SRS sẽ gỡ            ${r.srsCards}`)
  console.log('  — GIỮ LẠI, cần quyết định riêng —')
  console.log(`  người được mời chờ thưởng ${r.protectedUsers} (bằng chứng giữ: ${r.keptEvidence})`)
  console.log(`  khoá stem: lạ giữ nguyên  ${r.keptUnknownSrsKeys}`)
  console.log(`  kho SRS sai kiểu          ${r.keptSrsWrongShape}`)
}

async function main(): Promise<void> {
  const url = process.env.RETIRE_DATABASE_URL || process.env.DATABASE_URL
  if (!url) {
    console.error('Thiếu RETIRE_DATABASE_URL/DATABASE_URL.')
    process.exit(1)
  }
  // `--auto` (chạy cuối deploy): tự sao lưu sáu bảng + kiểm file rồi mới dọn; không có gì để dọn
  // thì không làm gì (không dump). Thay cho việc người vận hành tự gõ ba cờ.
  const auto = flag('auto')
  const doApply = flag('apply') || auto
  if (flag('apply') && !(flag('yes') && flag('backup-verified'))) {
    console.error('Chạy thật cần đủ --apply --yes --backup-verified (đã sao lưu VÀ thử phục hồi).')
    process.exit(2)
  }
  const batchArg = process.argv.find((a) => a.startsWith('--batch='))
  const batchSize = Math.min(1000, Math.max(1, Number(batchArg?.slice(8)) || 200))

  const db = new Client({ connectionString: url })
  await db.connect()
  try {
    const before = await scan(db)
    printReport(doApply ? 'TRƯỚC KHI GHI' : 'CHẠY KHÔ (không ghi gì)', before)
    if (auto) {
      const work =
        before.evidence +
        before.state +
        before.reviews +
        before.scratchpad +
        before.intentMixed +
        before.intentOnly +
        before.srsCards
      if (work === 0) {
        console.log('\n--auto: không còn dữ liệu bốn môn cần dọn — bỏ qua.')
        return
      }
      const dir = process.env.RETIRE_BACKUP_DIR || path.join(os.homedir(), 'dhcb-retire-backups')
      const b = await backupTargetTables(url, dir)
      console.log(`\n--auto: đã sao lưu sáu bảng (${b.bytes} byte) và kiểm đọc được → ${b.file}`)
    }
    if (!doApply) {
      console.log('\nThêm --apply --yes --backup-verified để chạy thật.')
      return
    }
    const done = await apply(db, {
      batchSize,
      onBatch: (step, n) => console.log(`  ${step}: lô ${n} hàng`),
    })
    console.log('\nĐÃ GHI:', JSON.stringify(done))
    printReport('SAU KHI GHI (kỳ vọng các mục "sẽ …" bằng 0)', await scan(db))
  } finally {
    await db.end()
  }
}

main().catch((err: unknown) => {
  console.error('Lỗi:', err instanceof Error ? err.message : err)
  process.exit(1)
})
