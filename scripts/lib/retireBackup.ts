// scripts/lib/retireBackup.ts — Sao lưu TỰ ĐỘNG các bảng sắp bị sửa trước khi dọn bốn môn đã gỡ
// (chế độ `--auto` của scripts/retire-subjects-data.ts, chạy cuối deploy).
//
// Chỉ dump đúng sáu bảng mà `apply` động tới (định dạng custom `-Fc`), rồi KIỂM file đọc được
// (`pg_restore --list` phải liệt kê đủ sáu bảng). Không đạt thì ném lỗi → CLI KHÔNG ghi gì.
// Không dùng shell (execFile) và không đưa mật khẩu lên argv: tách URL kết nối thành biến PG*.
// File dump chứa dữ liệu cá nhân → thư mục 0700, file 0600, KHÔNG tự xoá (người vận hành dọn
// sau khi hết thời hạn giữ).
import { execFile } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** Sáu bảng `apply` có thể sửa/xoá — nguồn duy nhất cho việc dump và kiểm tra. */
export const BACKUP_TABLES = [
  'platform.completion_evidence',
  'platform.completion_state',
  'public.stem_lesson_reviews',
  'platform.feature_state',
  'personal.learner_intent',
  'english.learning_progress',
] as const

/** Tách URL `postgres://u:p@h:port/db` thành biến môi trường libpq (không lộ mật khẩu trên argv). */
export function pgEnvFromUrl(url: string): Record<string, string> {
  const u = new URL(url)
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL không phải postgres://')
  }
  const env: Record<string, string> = { PGDATABASE: decodeURIComponent(u.pathname.slice(1)) }
  if (u.hostname) env.PGHOST = decodeURIComponent(u.hostname)
  if (u.port) env.PGPORT = u.port
  if (u.username) env.PGUSER = decodeURIComponent(u.username)
  if (u.password) env.PGPASSWORD = decodeURIComponent(u.password)
  const sslmode = u.searchParams.get('sslmode')
  if (sslmode) env.PGSSLMODE = sslmode
  return env
}

/** Kiểm bản liệt kê của `pg_restore --list` có đủ sáu bảng (dạng `TABLE DATA <schema> <bảng>`). */
export function listingHasAllTables(listing: string): boolean {
  return BACKUP_TABLES.every((t) => {
    const [schema, table] = t.split('.')
    return new RegExp(`TABLE DATA ${schema} ${table} `).test(listing)
  })
}

export interface BackupResult {
  file: string
  bytes: number
}

/** Dump + kiểm. Ném lỗi nếu bất kỳ bước nào không đạt. */
export async function backupTargetTables(
  databaseUrl: string,
  dir: string,
  now: Date = new Date(),
): Promise<BackupResult> {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stamp = now.toISOString().replace(/[:.]/g, '-')
  const file = path.join(dir, `retire-subjects-${stamp}.dump`)
  const env = { ...process.env, ...pgEnvFromUrl(databaseUrl) }
  const tableArgs = BACKUP_TABLES.flatMap((t) => ['--table', t])
  await run('pg_dump', ['--format=custom', '--no-owner', '--file', file, ...tableArgs], { env })
  fs.chmodSync(file, 0o600)
  const { size } = fs.statSync(file)
  if (size === 0) throw new Error('File sao lưu rỗng')
  const { stdout } = await run('pg_restore', ['--list', file], { maxBuffer: 16 * 1024 * 1024 })
  if (!listingHasAllTables(stdout)) throw new Error('File sao lưu thiếu bảng — không dọn')
  return { file, bytes: size }
}
