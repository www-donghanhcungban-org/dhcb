// scripts/backup-pg-to-r2.ts — Đẩy file backup Postgres (.sql.gz do cron `pg_dump` tạo) lên
// Cloudflare R2, để backup KHÔNG nằm cùng ổ đĩa với database gốc.
//
// VÌ SAO CẦN: cron `pg_dump` hiện tại (docs/setup-postgresql-vps.md mục 7) chỉ ghi vào
// /var/backups TRÊN CHÍNH máy chạy Postgres. Ổ đĩa/VPS đó hỏng → mất CẢ database gốc LẪN toàn
// bộ backup cùng lúc. Nguyên tắc backup cơ bản: bản sao phải nằm ở "vùng hỏng" (failure domain)
// khác với dữ liệu gốc.
//
// THIẾT KẾ: script này CHỈ upload file đã có sẵn, KHÔNG tự chạy pg_dump — tách bạch 2 việc:
// nếu R2 lỗi (mạng, hết quota, sai key) thì backup local vẫn được tạo bình thường, không ảnh
// hưởng gì. Chạy script này NGAY SAU cron pg_dump (xem hướng dẫn cron trong docs).
// Chạy lại nhiều lần an toàn: file đã có trên R2 (cùng tên + cùng kích thước) sẽ được bỏ qua,
// nên nếu R2 lỗi vài ngày, lần chạy kế tiếp tự động bù các ngày còn thiếu.
//
// ⚠️ BUCKET BACKUP PHẢI ĐỂ PRIVATE — khác hoàn toàn bucket audio (`R2_BUCKET`, bắt buộc
// public-read để trình duyệt phát audio, xem api/_lib/fileStorage.ts). File backup chứa TOÀN BỘ
// database: email người dùng, mật khẩu đã băm, session token. Để public = lộ sạch dữ liệu.
// Dùng BUCKET RIÊNG (`R2_BACKUP_BUCKET`), KHÔNG dùng chung bucket với audio.
//
// MÃ HOÁ: có ENV_BACKUP_PASSPHRASE (dùng CHUNG với backup:env/backup:system) thì chỉ đưa lên
// `<tên>.sql.gz.enc` (scripts/lib/backupCrypto.ts), không bao giờ đưa bản rõ. Thiếu passphrase thì
// vẫn đưa bản rõ như trước KÈM CẢNH BÁO, không dừng: cron đang chạy trên máy chủ có thể chưa truyền
// passphrase, dừng ngay ở lần triển khai này sẽ âm thầm làm mất sao lưu hằng đêm. Cron đã cấu hình
// xong thì thêm --require-encryption: từ đó thiếu passphrase là lỗi (thoát mã 1), không lùi về bản rõ.
// Mất passphrase là mất mọi bản sao đã mã hoá: cất nó NGOÀI máy chủ.
//
// DUMP QUÁ CŨ: `pg_dump` hỏng mỗi đêm thì thư mục chỉ còn dump cũ đã có trên R2. Dump cục bộ mới
// nhất quá BACKUP_MAX_AGE_HOURS thì script vẫn đưa hết dump lành lên, rồi thoát mã 1 và không dọn hạn.
//
// Cách chạy:
//   npm run backup:r2                          # upload các file trong BACKUP_DIR còn thiếu trên R2
//   npm run backup:r2 -- --require-encryption  # như trên, thiếu passphrase thì thoát mã 1
//   npm run backup:r2 -- --dry-run             # xem trước, không upload/xoá gì
//
// Biến môi trường (xem .env.example):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY  — dùng chung với audio
//   R2_BACKUP_BUCKET   — BẮT BUỘC, bucket RIÊNG cho backup (private!)
//   BACKUP_DIR         — thư mục chứa .sql.gz (mặc định /var/backups)
//   BACKUP_KEEP_DAYS   — số ngày giữ backup trên R2 (mặc định 30; 0 = không tự xoá)
//   BACKUP_MAX_AGE_HOURS — dump cục bộ mới nhất cũ hơn số giờ này thì báo lỗi (mặc định 36)
//   ENV_BACKUP_PASSPHRASE — truyền lúc chạy lệnh, KHÔNG đặt trong .env (xem backup-env-to-r2.ts)

import * as dotenv from 'dotenv'
import * as fs from 'node:fs'
import { createGunzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'
import * as path from 'node:path'
import {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3'
import { createEncryptedStream, encryptedSize, ENCRYPTED_SUFFIX } from './lib/backupCrypto'

dotenv.config()

const DRY_RUN = process.argv.includes('--dry-run')
const BACKUP_DIR = process.env.BACKUP_DIR || '/var/backups'
const KEY_PREFIX = 'pg-backups/'
const KEEP_DAYS = (() => {
  const v = Number(process.env.BACKUP_KEEP_DAYS)
  return Number.isFinite(v) && v >= 0 ? v : 30
})()

function fail(message: string): never {
  console.error(`[backup:r2] ❌ ${message}`)
  process.exit(1)
}

// ── Logic quyết định (hàm THUẦN, tách riêng để test được — xem backup-pg-to-r2.test.ts) ──

export interface LocalFile {
  name: string
  size: number
}

/**
 * Lọc ra những file cần upload: chưa có trên R2, HOẶC đã có nhưng kích thước khác (dấu hiệu lần
 * trước upload dở dang → phải đẩy lại, nếu không sẽ tưởng đã backup xong mà file trên R2 hỏng).
 */
export function filesNeedingUpload<T extends LocalFile>(
  local: T[],
  remote: Map<string, number>,
  keyPrefix: string,
): T[] {
  return local.filter((f) => remote.get(`${keyPrefix}${f.name}`) !== f.size)
}

/** Một object dự kiến có trên R2: `name`/`size` là của object, `source` là file dump cục bộ. */
export interface UploadItem extends LocalFile {
  source: LocalFile
  encrypted: boolean
}

/**
 * Mỗi dump cục bộ ứng với đúng một object: bản mã hoá hoặc bản rõ. Chạy thiếu passphrase mà R2 đã
 * có bản mã hoá của dump đó thì tính là đã sao lưu — không đẩy thêm bản rõ của dữ liệu đã được bảo vệ.
 */
export function planUploads(
  local: LocalFile[],
  remote: Map<string, number>,
  encrypt: boolean,
): UploadItem[] {
  return local.map((source) => {
    const name = `${source.name}${ENCRYPTED_SUFFIX}`
    const size = encryptedSize(source.size)
    return encrypt || remote.get(`${KEY_PREFIX}${name}`) === size
      ? { name, size, source, encrypted: true }
      : { ...source, source, encrypted: false }
  })
}

/**
 * Key của backup cũ hơn `keepDays` (dựa vào LastModified do R2 ghi, KHÔNG dựa tên file — tên do
 * cron đặt, có thể đổi định dạng). keepDays = 0 → không xoá gì.
 */
export function keysToPrune(
  objects: Array<{ key: string; lastModified: Date }>,
  keepDays: number,
  now: number,
): string[] {
  if (!Number.isFinite(keepDays) || keepDays <= 0) return []
  const cutoff = now - keepDays * 24 * 60 * 60 * 1000
  const dumps = objects.filter((o) => /^pg-backups\/[^/]+\.sql\.gz(\.enc)?$/.test(o.key))
  // Nếu tất cả đều quá hạn, giữ nguyên toàn bộ cho đến khi có bản mới.
  if (!dumps.some((o) => o.lastModified.getTime() >= cutoff && o.lastModified.getTime() <= now))
    return []
  return dumps.filter((o) => o.lastModified.getTime() < cutoff).map((o) => o.key)
}

/** Đọc BACKUP_MAX_AGE_HOURS. Bỏ trống dùng mặc định; giá trị sai thì ném lỗi, không đoán. */
export function parseMaxDumpAgeHours(raw: string | undefined): number {
  if (!raw?.trim()) return 36
  const hours = Number(raw)
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new Error(
      `BACKUP_MAX_AGE_HOURS="${raw}" không hợp lệ — phải là số giờ lớn hơn 0 (bỏ trống = 36).`,
    )
  }
  return hours
}

/**
 * Lý do dump cục bộ mới nhất bị coi là quá cũ, hoặc undefined. Tuổi tính theo giờ sửa tệp, không theo
 * tên (tên có thể không mang ngày); giờ sửa ở tương lai không chứng minh `pg_dump` còn chạy nên bỏ qua.
 */
function staleDumpReason(
  mtimes: Map<string, number>,
  maxAgeHours: number,
  now: number,
): string | undefined {
  const [newest] = [...mtimes].filter(([, mtime]) => mtime <= now).sort((a, b) => b[1] - a[1])
  const hint = 'Cron pg_dump có thể đang hỏng, xem docs/setup-postgresql-vps.md mục 7.'
  if (!newest) return `Không có dump nào có giờ tạo hợp lệ. ${hint}`
  const ageHours = (now - newest[1]) / 3_600_000
  if (ageHours <= maxAgeHours) return undefined
  return (
    `Dump mới nhất "${newest[0]}" đã cũ ${Math.floor(ageHours)} giờ ` +
    `(ngưỡng ${maxAgeHours} giờ). ${hint}`
  )
}

function getClient(): S3Client {
  const accountId = process.env.R2_ACCOUNT_ID
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  if (!accountId || !accessKeyId || !secretAccessKey) {
    fail('Thiếu R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY trong .env')
  }
  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    // Giống api/_lib/fileStorage.ts: R2 không tương thích cơ chế checksum mặc định mới của
    // AWS SDK (gây SignatureDoesNotMatch dù key đúng) — xem comment chi tiết ở file đó.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
}

// Danh sách object đã có trên R2: key → size (dùng size để phát hiện file upload dở lần trước)
async function listRemote(client: S3Client, bucket: string): Promise<Map<string, number>> {
  const found = new Map<string, number>()
  let token: string | undefined
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: KEY_PREFIX, ContinuationToken: token }),
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key) found.set(obj.Key, obj.Size ?? -1)
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (token)
  return found
}

/** Lỗi thuộc riêng một file dump (hỏng, rỗng, đang ghi dở), không phải lỗi của R2. */
class BadDumpError extends Error {}

async function uploadOne(
  client: S3Client,
  bucket: string,
  filePath: string,
  item: UploadItem,
  passphrase: string | undefined,
): Promise<void> {
  if (item.encrypted && !passphrase) throw new Error('Thiếu passphrase để mã hoá bản sao.')
  // Dùng stream + ContentLength thay vì đọc cả file vào RAM: backup có thể lên hàng trăm MB khi
  // dữ liệu lớn dần, đọc hết vào Buffer sẽ ăn RAM vô ích trên máy DB đang phục vụ production.
  const body =
    item.encrypted && passphrase
      ? createEncryptedStream(filePath, item.source.size, passphrase)
      : fs.createReadStream(filePath)
  // SDK chỉ nối ống body vào request: nguồn hỏng giữa chừng thì request chờ mãi số byte còn thiếu.
  // Tự huỷ request và ném lại lỗi gốc để cron thoát mã khác 0 thay vì treo.
  const abort = new AbortController()
  let sourceError: Error | undefined
  body.once('error', (err: Error) => {
    sourceError = err
    abort.abort()
  })
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: `${KEY_PREFIX}${item.name}`,
        Body: body,
        ContentLength: item.size,
        ContentType: item.encrypted ? 'application/octet-stream' : 'application/gzip',
      }),
      { abortSignal: abort.signal },
    )
  } catch (err) {
    throw sourceError ? new BadDumpError(sourceError.message) : err
  } finally {
    body.destroy()
  }
}

// Xoá backup cũ hơn KEEP_DAYS trên R2 (quyết định bằng keysToPrune() — hàm thuần, có test).
// Đọc theo luồng, không giữ nội dung bản sao trong RAM. Gzip hợp lệ chưa chứng
// minh khôi phục được, vẫn cần verify-pg-backup.sh với PostgreSQL biệt lập.
export async function verifyDumpFile(filePath: string) {
  let bytes = 0
  await pipeline(
    fs.createReadStream(filePath),
    createGunzip(),
    new Writable({
      write(chunk, _encoding, done) {
        bytes += chunk.length
        done()
      },
    }),
  )
  if (!bytes) throw new Error('Bản sao PostgreSQL rỗng')
}

/** Kiểm gzip của file dump và chắc rằng nó không đổi trong lúc kiểm. Trả giờ sửa file. */
async function verifyUnchangedDump(filePath: string, size: number): Promise<number> {
  try {
    const before = fs.statSync(filePath)
    await verifyDumpFile(filePath)
    const after = fs.statSync(filePath)
    if (after.size !== size || after.mtimeMs !== before.mtimeMs)
      throw new Error('Bản sao thay đổi khi đang kiểm tra')
    return after.mtimeMs
  } catch (err) {
    throw new BadDumpError(err instanceof Error ? err.message : String(err))
  }
}

export async function pruneRemote(
  client: S3Client,
  bucket: string,
  verified: Map<string, number>,
  { keepDays, dryRun }: { keepDays: number; dryRun: boolean } = {
    keepDays: KEEP_DAYS,
    dryRun: DRY_RUN,
  },
): Promise<number> {
  if (keepDays === 0) return 0
  const objects: Array<{ key: string; lastModified: Date; size: number | undefined }> = []

  let token: string | undefined
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: KEY_PREFIX, ContinuationToken: token }),
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key && obj.LastModified)
        objects.push({ key: obj.Key, lastModified: obj.LastModified, size: obj.Size })
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (token)

  const now = Date.now()
  const cutoff = now - keepDays * 86400000
  if (
    !objects.some(
      (o) =>
        o.size &&
        verified.get(o.key) === o.size &&
        o.lastModified.getTime() >= cutoff &&
        o.lastModified.getTime() <= now,
    )
  ) {
    console.warn('[backup:r2] Bỏ qua dọn dẹp vì chưa đối chiếu được bản mới trên R2.')
    return 0
  }
  const stale = keysToPrune(objects, keepDays, now)
  if (stale.length === 0) return 0
  if (dryRun) {
    console.log(`[backup:r2] (dry-run) sẽ xoá ${stale.length} backup cũ hơn ${keepDays} ngày`)
    return stale.length
  }

  // DeleteObjects giới hạn 1000 key/lần
  for (let i = 0; i < stale.length; i += 1000) {
    const batch = stale.slice(i, i + 1000)
    const result = await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })) },
      }),
    )
    if (result.Errors?.length)
      throw new Error('R2 báo lỗi khi xoá ' + result.Errors.length + ' bản cũ')
  }
  return stale.length
}

function listDumps(dir: string): string[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql.gz'))
    .sort()
}

export interface BackupOptions {
  bucket: string
  backupDir: string
  keepDays: number
  maxDumpAgeHours: number
  dryRun: boolean
  passphrase: string | undefined
}

/**
 * Một lượt sao lưu trọn vẹn: từng dump còn thiếu được kiểm gzip rồi đưa lên → dọn bản hết hạn.
 * Dump hỏng hay dump mới nhất quá cũ không chặn dump lành, nhưng cuối lượt vẫn ném lỗi nêu tên để
 * cron thoát mã 1.
 */
export async function runBackup(client: S3Client, options: BackupOptions): Promise<void> {
  const { bucket, backupDir, keepDays, dryRun, passphrase } = options
  console.log(`[backup:r2] Bucket: ${bucket} · Thư mục: ${backupDir} · Giữ ${keepDays} ngày`)
  if (dryRun) console.log('[backup:r2] CHẾ ĐỘ DRY-RUN — không upload/xoá gì.')
  if (!passphrase) {
    console.warn(
      '[backup:r2] ⚠️  CẢNH BÁO: thiếu ENV_BACKUP_PASSPHRASE — bản sao cơ sở dữ liệu lên R2 KHÔNG ' +
        'ĐƯỢC MÃ HOÁ. Truyền passphrase cho cron rồi thêm --require-encryption ' +
        '(docs/setup-postgresql-vps.md mục 7.2).',
    )
  }

  const failed: string[] = []
  const reportBadDump = (name: string, err: unknown) => {
    const reason = `${name}: ${err instanceof Error ? err.message : String(err)}`
    console.error(`[backup:r2] ❌ Không sao lưu được ${reason}`)
    failed.push(reason)
  }

  const remote = await listRemote(client, bucket)
  // Đưa lên theo giờ tạo dump, cũ trước: restore:r2 coi bản đưa lên sau cùng là bản mới nhất.
  const mtimes = new Map<string, number>()
  const local: LocalFile[] = []
  for (const name of listDumps(backupDir)) {
    try {
      const stat = fs.statSync(path.join(backupDir, name))
      mtimes.set(name, stat.mtimeMs)
      local.push({ name, size: stat.size })
    } catch (err) {
      reportBadDump(name, err) // liên kết hỏng, hoặc tệp vừa bị cron dọn
    }
  }
  // Báo ngay để R2 có lỗi giữa chừng thì log vẫn còn dòng này; chỉ ném lỗi sau khi đưa xong dump lành.
  const stale = staleDumpReason(mtimes, options.maxDumpAgeHours, Date.now())
  if (stale) console.error(`[backup:r2] ❌ ${stale}`)

  local.sort((a, b) => mtimes.get(a.name)! - mtimes.get(b.name)!)
  const items = planUploads(local, remote, passphrase !== undefined)
  const toUpload = filesNeedingUpload(items, remote, KEY_PREFIX)
  const skipped = items.length - toUpload.length

  const verified = new Map<string, number>()
  const cutoff = Date.now() - keepDays * 86400000
  const isRecent = (mtimeMs: number) => keepDays > 0 && mtimeMs >= cutoff && mtimeMs <= Date.now()

  let uploaded = 0
  for (const item of toUpload) {
    const file = path.join(backupDir, item.source.name)
    const label = `${item.name} (${(item.size / 1e6).toFixed(1)} MB)`
    try {
      const mtimeMs = await verifyUnchangedDump(file, item.source.size)
      if (dryRun) {
        console.log(`[backup:r2] (dry-run) sẽ upload ${label}`)
      } else {
        process.stdout.write(`[backup:r2] Upload ${label}... `)
        await uploadOne(client, bucket, file, item, passphrase)
        console.log('xong.')
      }
      uploaded++
      if (isRecent(mtimeMs)) verified.set(KEY_PREFIX + item.name, item.size)
    } catch (err) {
      // Dump hỏng không được chặn dump lành. Lỗi phía R2 thì dừng hẳn: đưa tiếp bản mới rồi đêm sau
      // mới bù bản cũ sẽ làm bản cũ thành "mới nhất" trên R2.
      if (!(err instanceof BadDumpError)) throw err
      reportBadDump(item.source.name, err)
    }
  }

  // Đêm không có gì mới để đưa lên: kiểm một bản gần đây đã có trên R2 làm căn cứ dọn hạn. Không
  // giải nén lại cả tuần sao lưu chỉ để dọn.
  if (verified.size === 0 && failed.length === 0) {
    const pending = new Set(toUpload)
    const latest = [...items]
      .reverse()
      .find((item) => !pending.has(item) && isRecent(mtimes.get(item.source.name)!))
    if (latest) {
      try {
        await verifyUnchangedDump(path.join(backupDir, latest.source.name), latest.source.size)
        verified.set(KEY_PREFIX + latest.name, latest.size)
      } catch (err) {
        reportBadDump(latest.source.name, err)
      }
    }
  }

  // Có dump hỏng hoặc không có dump mới thì không dọn hạn: bản cũ trên R2 có thể là bản lành cuối cùng.
  const problems = stale ? [stale] : []
  if (failed.length > 0) {
    problems.unshift(
      `${failed.length} dump trong "${backupDir}" không sao lưu được — ${failed.join('; ')}. ` +
        'Xem lại rồi xoá hoặc tạo lại dump hỏng.',
    )
  }
  if (problems.length > 0) {
    const done = dryRun ? '(dry-run) sẽ upload' : 'Đã upload'
    throw new Error(
      `${problems.join(' ')} ${done} ${uploaded} dump lành, KHÔNG dọn bản hết hạn trên R2.`,
    )
  }
  const pruned = await pruneRemote(client, bucket, verified, { keepDays, dryRun })

  console.log(
    `[backup:r2] ✅ Hoàn tất — upload ${uploaded}, bỏ qua ${skipped} (đã có), xoá cũ ${pruned}.`,
  )
}

async function main(): Promise<void> {
  const bucket = process.env.R2_BACKUP_BUCKET
  if (!bucket) {
    fail(
      'Thiếu R2_BACKUP_BUCKET — PHẢI là bucket RIÊNG, để PRIVATE (khác R2_BUCKET của audio vốn ' +
        'public-read). File backup chứa toàn bộ dữ liệu người dùng, xem comment đầu file.',
    )
  }
  if (bucket === process.env.R2_BUCKET) {
    fail(
      `R2_BACKUP_BUCKET trùng R2_BUCKET ("${bucket}") — bucket audio là PUBLIC-READ, đẩy backup ` +
        'vào đó sẽ LỘ TOÀN BỘ dữ liệu người dùng ra Internet. Tạo bucket riêng, để private.',
    )
  }

  const passphrase = process.env.ENV_BACKUP_PASSPHRASE || undefined
  if (!passphrase && process.argv.includes('--require-encryption')) {
    fail(
      'Có --require-encryption nhưng thiếu ENV_BACKUP_PASSPHRASE — KHÔNG đưa bản nào lên R2. ' +
        'Kiểm tra file biến của cron (biến phải được export, xem docs/deploy-vps-ubuntu.md Bước 2b).',
    )
  }

  const maxDumpAgeHours = parseMaxDumpAgeHours(process.env.BACKUP_MAX_AGE_HOURS)

  if (!fs.existsSync(BACKUP_DIR)) {
    fail(
      `Không thấy thư mục backup "${BACKUP_DIR}" — đặt lại BACKUP_DIR hoặc kiểm tra cron pg_dump.`,
    )
  }

  const localFiles = listDumps(BACKUP_DIR)

  if (localFiles.length === 0) {
    fail(
      `Thư mục "${BACKUP_DIR}" không có file .sql.gz nào — cron pg_dump đã chạy chưa? ` +
        '(xem docs/setup-postgresql-vps.md mục 7)',
    )
  }

  await runBackup(getClient(), {
    bucket,
    backupDir: BACKUP_DIR,
    keepDays: KEEP_DAYS,
    maxDumpAgeHours,
    dryRun: DRY_RUN,
    passphrase,
  })
}

// Chỉ tự chạy main() khi file này được CHẠY TRỰC TIẾP (npm run backup:r2) — KHÔNG chạy khi bị
// import (backup-pg-to-r2.test.ts import filesNeedingUpload/keysToPrune để test). Thiếu guard
// này thì mỗi lần chạy test, main() sẽ tự thực thi (thiếu R2 credentials) và gọi process.exit(1)
// giữa lúc Vitest đang chạy — làm nhiễu kết quả test dù các assertion vẫn đúng.
const isMainModule = process.argv[1] && import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  main().catch((err) => {
    // In lỗi rõ ràng + thoát mã khác 0 để cron/giám sát biết mà cảnh báo — backup lỗi âm thầm là
    // tình huống nguy hiểm nhất (tưởng có backup nhưng thật ra không).
    console.error('[backup:r2] ❌ Lỗi:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
