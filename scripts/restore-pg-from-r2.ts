// scripts/restore-pg-from-r2.ts — Khôi phục Postgres THẬT từ backup trên Cloudflare R2, dùng
// khi VPS Postgres đã SẬP HẲN (mất luôn /var/backups local) hoặc cần dựng lại từ đầu trên máy
// mới. Đây là phần còn thiếu trong bộ 3 công cụ backup:
//   1. Cron pg_dump (docs/setup-postgresql-vps.md mục 7)         → TẠO backup
//   2. scripts/backup-pg-to-r2.ts (npm run backup:r2)            → ĐẨY backup lên R2
//   3. scripts/restore-pg-from-r2.ts (file này, npm run restore:r2) → LẤY VỀ + KHÔI PHỤC THẬT
//   (khác scripts/verify-pg-backup.sh — script đó chỉ test vào DB TẠM rồi xoá, không khôi phục
//   thật, và giả định file backup còn nằm local — không đúng khi cả VPS đã sập.)
//
// ⚠️ SCRIPT NÀY CÓ THỂ PHÁ HUỶ DỮ LIỆU nếu chạy nhầm target — mục --restore-into sẽ DROP +
// TẠO LẠI database đích trước khi restore. Đọc kỹ docs/ke-hoach-khoi-phuc-su-co-server.md trước khi
// chạy trên bất kỳ database nào đang có dữ liệu thật muốn giữ.
//
// Cách dùng:
//   npm run restore:r2 -- --list
//     Liệt kê các backup có trên R2 (mới nhất trước), không tải/đổi gì.
//
//   npm run restore:r2 -- --download [--key <tên-file>] [--out <đường-dẫn>]
//     CHỈ tải file về, KHÔNG đụng vào Postgres nào — an toàn tuyệt đối. Không truyền --key thì
//     tự lấy bản mới nhất. Không truyền --out thì lưu vào thư mục hiện tại; --out là thư mục có
//     sẵn thì lưu vào trong đó. Bản mã hoá: có
//     ENV_BACKUP_PASSPHRASE thì giải mã luôn ra .sql.gz; thiếu thì giữ nguyên .enc.
//
//   npm run restore:r2 -- --download --from-file <file.sql.gz.enc> [--out <đường-dẫn>]
//     Giải mã một file .enc đã có trên máy, không cần R2.
//
//   npm run restore:r2 -- --restore-into <ten_database> [--key <tên-file>] --yes
//     Tải backup (nếu chưa có local) + DROP database đích (nếu đã tồn tại) + TẠO LẠI + khôi
//     phục. Thêm --from-file <file.sql.gz hoặc .enc> để dùng file ĐÃ tải sẵn, bỏ qua R2 (không
//     tải lại bản dump lớn khi lần restore trước hỏng giữa chừng). BẮT BUỘC --yes (không có chế độ hỏi tương tác — kịch bản khẩn cấp thường chạy qua
//     script tự động/SSH, không có người ngồi gõ "yes" giữa lúc dịch vụ đang sập).
//
// Biến môi trường (xem .env.example):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BACKUP_BUCKET — giống backup:r2
//   RESTORE_PSQL_URL — connection string tới Postgres SUPERUSER trên máy đích (KHÔNG phải
//     DATABASE_URL của app — cần quyền DROP/CREATE DATABASE, thường là postgres://postgres@...)
//   ENV_BACKUP_PASSPHRASE — cần cho bản .sql.gz.enc; phải là passphrase LÚC bản đó được tạo
//
// "Mới nhất" = đưa lên R2 sau cùng. Có bản khác mang ngày mới hơn trong tên, hoặc bản sau cùng không có
// ngày trong tên mà bản khác có, thì --download cảnh báo, còn --restore-into từ chối cho tới khi chọn
// rõ bằng --key.
// Loại file nhận bằng byte đầu tệp (scripts/lib/backupCrypto.ts), không chỉ bằng đuôi tên.
// File tải về và file giải mã nằm trong thư mục tạm .restore-XXXXXX quyền 0700 ở thư mục hiện tại,
// bị xoá ở mọi nhánh kết thúc (trừ khi tiến trình bị SIGKILL).

import * as dotenv from 'dotenv'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { S3Client, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { decryptBackupFile, detectBackupFormat, ENCRYPTED_SUFFIX } from './lib/backupCrypto'
import { redactConnectionUrl, withPrivateWorkDir } from './lib/restoreSafety'

dotenv.config()

const KEY_PREFIX = 'pg-backups/'

function fail(message: string): never {
  console.error(`[restore:r2] ❌ ${message}`)
  process.exit(1)
}

function getArg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i !== -1 ? process.argv[i + 1] : undefined
}
function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`)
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
    requestChecksumCalculation: 'WHEN_REQUIRED',
  })
}

function getBucket(): string {
  const bucket = process.env.R2_BACKUP_BUCKET
  if (!bucket) fail('Thiếu R2_BACKUP_BUCKET trong .env — xem .env.example.')
  return bucket
}

interface RemoteBackup {
  key: string
  size: number
  lastModified: Date
}

// Danh sách backup trên R2, MỚI NHẤT TRƯỚC (dùng LastModified — đáng tin hơn tên file).
async function listBackups(client: S3Client, bucket: string): Promise<RemoteBackup[]> {
  const found: RemoteBackup[] = []
  let token: string | undefined
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: KEY_PREFIX, ContinuationToken: token }),
    )
    for (const obj of res.Contents ?? []) {
      if (obj.Key && obj.Size !== undefined && obj.LastModified) {
        found.push({ key: obj.Key, size: obj.Size, lastModified: obj.LastModified })
      }
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined
  } while (token)
  return found.sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime())
}

async function downloadBackup(
  client: S3Client,
  bucket: string,
  key: string,
  outPath: string,
): Promise<void> {
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  const body = res.Body as Readable | undefined
  if (!body) throw new Error(`Không đọc được nội dung "${key}" từ R2 (Body rỗng).`)
  // 0600: bản rõ kiểu cũ cũng chứa toàn bộ dữ liệu người dùng.
  await pipeline(body, fs.createWriteStream(outPath, { flags: 'wx', mode: 0o600 }))
}

async function cmdList(): Promise<void> {
  const client = getClient()
  const bucket = getBucket()
  const backups = await listBackups(client, bucket)
  if (backups.length === 0) {
    console.log(`[restore:r2] Không có backup nào trong bucket "${bucket}".`)
    return
  }
  console.log(`[restore:r2] ${backups.length} backup trong "${bucket}" (mới nhất trước):`)
  for (const b of backups) {
    const name = b.key.slice(KEY_PREFIX.length)
    console.log(
      `  ${b.lastModified.toISOString()}  ${(b.size / 1e6).toFixed(1).padStart(8)} MB  ${name}`,
    )
  }
}

/** Ngày (YYYYMMDD) ghi trong tên bản sao; tên không mang ngày thì undefined. */
function dateInName(key: string): string | undefined {
  const match = /(?<!\d)(20\d\d)-?([01]\d)-?([0-3]\d)(?!\d)/.exec(key)
  return match ? `${match[1]}${match[2]}${match[3]}` : undefined
}

/**
 * Bản mới nhất = đưa lên R2 sau cùng. Lượt sao lưu đứt giữa chừng hay bù bản cũ có thể làm bản CŨ
 * lên sau. Tên bản khác mang ngày mới hơn, hoặc tên bản sau cùng không có ngày để so với bản có ngày,
 * thì trả lời nhắc để người vận hành chọn bằng --key.
 */
function pickLatest(backups: RemoteBackup[]): { key: string; warning?: string } {
  const latest = backups[0]!.key
  const latestDate = dateInName(latest)
  let newer: { key: string; date: string } | undefined
  for (const { key } of backups) {
    const date = dateInName(key)
    if (date && date > (newer?.date ?? latestDate ?? '')) newer = { key, date }
  }
  if (!newer) return { key: latest }
  const [latestName, newerName] = [latest, newer.key].map((key) => key.slice(KEY_PREFIX.length))
  return {
    key: latest,
    warning:
      `Bản đưa lên R2 sau cùng là "${latestName}" ` +
      (latestDate
        ? `nhưng "${newerName}" mang ngày mới hơn. `
        : `nhưng tên nó không có ngày, không biết có mới hơn "${newerName}" không. `) +
      `Chọn rõ bản cần dùng: --key ${newerName} (hoặc --key ${latestName}).`,
  }
}

async function resolveKey(
  client: S3Client,
  bucket: string,
  requested: string | undefined,
  onAmbiguous: 'warn' | 'refuse',
): Promise<string> {
  const backups = await listBackups(client, bucket)
  if (backups.length === 0) throw new Error(`Bucket "${bucket}" không có backup nào.`)

  if (!requested) {
    const { key, warning } = pickLatest(backups)
    if (warning && onAmbiguous === 'refuse') throw new Error(`${warning} KHÔNG đụng tới database.`)
    if (warning) console.warn(`[restore:r2] ⚠️  CẢNH BÁO: ${warning}`)
    return key
  }

  const full = requested.startsWith(KEY_PREFIX) ? requested : `${KEY_PREFIX}${requested}`
  const found = backups.find((b) => b.key === full)
  if (!found) {
    throw new Error(
      `Không thấy "${requested}" trên R2. Chạy "npm run restore:r2 -- --list" để xem tên đúng.`,
    )
  }
  return full
}

/** Nơi lấy bản sao: file có sẵn trên máy, hoặc object trên R2 (thiếu `key` = bản mới nhất). */
export type DumpSource =
  { fromFile: string } | { client: S3Client; bucket: string; key?: string | undefined }

function sourceFromArgs(): DumpSource {
  const fromFile = getArg('from-file')
  if (!fromFile) return { client: getClient(), bucket: getBucket(), key: getArg('key') }
  if (!fs.existsSync(fromFile)) fail(`Không thấy file "${fromFile}" (tham số --from-file).`)
  return { fromFile: path.resolve(fromFile) }
}

const NEED_PASSPHRASE =
  'Bản sao này đã mã hoá nhưng thiếu ENV_BACKUP_PASSPHRASE — truyền qua biến môi trường lúc chạy lệnh.'
const UNKNOWN_FORMAT =
  'không phải .sql.gz cũng không phải bản sao mã hoá của dự án (hỏng hoặc tải dở).'

/** Lấy bản sao về `outPath` (hoặc thư mục hiện tại), giải mã nếu có passphrase. Trả đường dẫn. */
export async function downloadDump(
  source: DumpSource,
  options: { out?: string | undefined; passphrase: string | undefined },
): Promise<string> {
  const { passphrase } = options
  const local = 'fromFile' in source ? source.fromFile : undefined
  const key =
    'fromFile' in source ? '' : await resolveKey(source.client, source.bucket, source.key, 'warn')
  const name = local ? path.basename(local) : key.slice(KEY_PREFIX.length)
  const plainName = name.endsWith(ENCRYPTED_SUFFIX) ? name.slice(0, -ENCRYPTED_SUFFIX.length) : name
  // --out là thư mục có sẵn → lưu vào trong đó; để tới bước đổi tên mới lỗi thì mất công tải dump lớn.
  const outIsDir =
    options.out !== undefined && fs.statSync(options.out, { throwIfNoEntry: false })?.isDirectory()
  const targetPath = (fileName: string) =>
    outIsDir ? path.resolve(options.out!, fileName) : path.resolve(options.out ?? fileName)
  const plainPath = targetPath(plainName)
  if (local && path.resolve(local) === plainPath)
    throw new Error('File kết quả trùng file nguồn — truyền --out <đường-dẫn khác>.')

  // Cùng thư mục với file đích để bước đổi tên cuối là nguyên tử, không để lại file dở dang.
  return withPrivateWorkDir(path.dirname(plainPath), async (work) => {
    const raw = local ?? path.join(work, 'tai-ve')
    if (!('fromFile' in source)) {
      console.log(`[restore:r2] Tải "${key}"...`)
      await downloadBackup(source.client, source.bucket, key, raw)
    }
    const format = detectBackupFormat(raw)
    if (format === 'unknown') throw new Error(`"${name}" ${UNKNOWN_FORMAT}`)

    if (format === 'gzip') {
      if (local) throw new Error(`"${local}" không mã hoá — dùng thẳng được, không cần giải mã.`)
      fs.renameSync(raw, plainPath)
      console.log(`[restore:r2] ✅ Đã tải xong: ${plainPath}`)
      return plainPath
    }
    if (!passphrase) {
      if (local) throw new Error(NEED_PASSPHRASE)
      const encPath = targetPath(name)
      fs.renameSync(raw, encPath)
      console.log(
        `[restore:r2] ✅ Đã tải xong: ${encPath}\n` +
          '[restore:r2] ⚠️  File CÒN MÃ HOÁ vì thiếu ENV_BACKUP_PASSPHRASE. Giải mã (đặt passphrase trước):\n' +
          `  npm run restore:r2 -- --download --from-file "${encPath}" --out <file.sql.gz>`,
      )
      return encPath
    }
    const plain = path.join(work, 'giai-ma')
    try {
      await decryptBackupFile(raw, plain, passphrase)
    } catch (err) {
      if (local) throw err
      // Giữ bản MÃ HOÁ đã tải: gõ sai passphrase lúc sự cố không phải tải lại dump lớn.
      const encPath = `${plainPath}${ENCRYPTED_SUFFIX}`
      fs.renameSync(raw, encPath)
      throw new Error(`${(err as Error).message} Bản mã hoá giữ ở "${encPath}".`)
    }
    fs.renameSync(plain, plainPath)
    console.log(`[restore:r2] ✅ Đã giải mã và xác thực: ${plainPath}`)
    return plainPath
  })
}

async function cmdDownload(): Promise<void> {
  await downloadDump(sourceFromArgs(), {
    out: getArg('out'),
    passphrase: process.env.ENV_BACKUP_PASSPHRASE,
  })
}

async function cmdRestoreInto(targetDb: string): Promise<void> {
  assertSafeDatabaseName(targetDb)
  if (!hasFlag('yes')) {
    fail(
      'Thiếu --yes. Lệnh này sẽ XOÁ VÀ TẠO LẠI database đích trước khi khôi phục — bắt buộc ' +
        'xác nhận rõ ràng bằng --yes. Đọc docs/ke-hoach-khoi-phuc-su-co-server.md trước khi chạy.',
    )
  }
  const psqlUrl = process.env.RESTORE_PSQL_URL
  if (!psqlUrl) {
    fail(
      'Thiếu RESTORE_PSQL_URL — connection string SUPERUSER (KHÔNG phải DATABASE_URL của app), ' +
        'cần quyền DROP/CREATE DATABASE. Xem .env.example.',
    )
  }

  // --from-file: dùng file CÓ SẴN, bỏ qua R2 hoàn toàn. Hai lý do:
  //   1. Sự cố thật: đã `--download` bản dump vài GB rồi mà lần restore đầu hỏng giữa chừng —
  //      không có lý do gì tải lại từ đầu trong lúc dịch vụ đang sập.
  //   2. Kiểm chứng được nhánh PHÁ HUỶ này trên cụm Postgres nháp mà không cần khoá R2
  //      (nợ kỹ thuật cũ: nhánh --restore-into chưa từng được chạy thử thật).
  await restoreDump(sourceFromArgs(), {
    targetDb,
    psqlUrl,
    passphrase: process.env.ENV_BACKUP_PASSPHRASE,
  })
}

export interface RestoreOptions {
  targetDb: string
  psqlUrl: string
  passphrase: string | undefined
}

/** Chuẩn bị dump rõ ĐÃ xác thực rồi mới gọi bước phá huỷ `replaceDatabase`. */
export async function restoreDump(source: DumpSource, options: RestoreOptions): Promise<void> {
  assertSafeDatabaseName(options.targetDb)
  if ('fromFile' in source && detectBackupFormat(source.fromFile) === 'gzip') {
    console.log(`[restore:r2] Dùng file có sẵn "${source.fromFile}" (bỏ qua R2).`)
    return replaceDatabase(source.fromFile, options) // file của người dùng — KHÔNG tự xoá
  }

  let key = ''
  if (!('fromFile' in source)) {
    key = await resolveKey(source.client, source.bucket, source.key, 'refuse')
    // Báo sớm, khỏi tải vài GB rồi mới biết thiếu passphrase.
    if (key.endsWith(ENCRYPTED_SUFFIX) && !options.passphrase) throw new Error(NEED_PASSPHRASE)
  }
  await withPrivateWorkDir(process.cwd(), async (work) => {
    let raw: string
    if ('fromFile' in source) {
      raw = source.fromFile
    } else {
      raw = path.join(work, 'tai-ve')
      console.log(`[restore:r2] Tải "${key}" về thư mục tạm "${work}"...`)
      await downloadBackup(source.client, source.bucket, key, raw)
    }
    const format = detectBackupFormat(raw)
    if (format === 'unknown') throw new Error(`Bản sao ${UNKNOWN_FORMAT} KHÔNG đụng tới database.`)
    if (format === 'gzip') return replaceDatabase(raw, options)

    if (!options.passphrase) throw new Error(NEED_PASSPHRASE)
    console.log('[restore:r2] Giải mã và xác thực bản sao...')
    const plain = path.join(work, 'giai-ma')
    try {
      await decryptBackupFile(raw, plain, options.passphrase)
    } catch (err) {
      throw new Error(`${(err as Error).message} KHÔNG đụng tới database.`)
    }
    // Bản mã hoá tự tải đã hết việc: xoá sớm để đĩa không phải chứa hai bản dump lớn lúc nạp.
    if (!('fromFile' in source)) fs.unlinkSync(raw)
    return replaceDatabase(plain, options)
  })
}

/** PHÁ HUỶ: xoá + tạo lại database đích rồi nạp dump `.sql.gz` ở `localPath`. */
async function replaceDatabase(localPath: string, options: RestoreOptions): Promise<void> {
  const { targetDb, psqlUrl } = options
  // Kiểm file TRƯỚC bước phá huỷ: dump hỏng/tải dở thì dừng khi database cũ còn nguyên.
  console.log(`[restore:r2] Kiểm tính toàn vẹn gzip của "${localPath}"...`)
  await assertGzipIntact(localPath)

  console.log(`[restore:r2] ⚠️  Xoá + tạo lại database "${targetDb}"...`)
  try {
    execFileSync(
      'psql',
      ['-X', '-v', 'ON_ERROR_STOP=1', psqlUrl, '-c', `drop database if exists ${targetDb};`],
      {
        stdio: 'inherit',
      },
    )
    execFileSync(
      'psql',
      ['-X', '-v', 'ON_ERROR_STOP=1', psqlUrl, '-c', `create database ${targetDb};`],
      { stdio: 'inherit' },
    )
  } catch (err) {
    rethrowWithoutCommand(err, `Xoá/tạo lại database "${targetDb}"`)
  }

  console.log(`[restore:r2] Khôi phục dữ liệu vào "${targetDb}"...`)
  // Ghép connection string trỏ đúng database đích thay vì database mặc định của psqlUrl.
  const targetUrl = psqlUrl.replace(/\/[^/?]*(\?|$)/, `/${targetDb}$1`)
  await runRestorePipeline(localPath, targetUrl)

  const users = verifyRestoredDatabase(targetUrl)
  console.log(
    `[restore:r2] ✅ Khôi phục xong vào database "${targetDb}" (public.users: ${users} dòng).`,
  )
  console.log(`  Kiểm lại: psql "${redactConnectionUrl(targetUrl)}"`)
}

/** Tên database đích được ghép vào DROP/CREATE và URL → chỉ nhận định danh Postgres thường. */
const SAFE_DB_NAME = /^[a-z_][a-z0-9_]{0,62}$/

export function assertSafeDatabaseName(name: string): void {
  if (!SAFE_DB_NAME.test(name)) {
    throw new Error(
      `Tên database "${name}" không hợp lệ — chỉ chữ thường, số, gạch dưới, bắt đầu bằng chữ/gạch dưới.`,
    )
  }
}

/**
 * Lỗi của execFileSync chứa NGUYÊN dòng lệnh — tức cả connection string có mật khẩu — và
 * `main().catch` sẽ in nó ra. Ném lại lỗi chỉ mang tên bước + mã thoát (AUD-SEC-003).
 * stderr của psql đã hiện trực tiếp nhờ stdio 'inherit', không mất thông tin chẩn đoán.
 */
function rethrowWithoutCommand(err: unknown, step: string): never {
  const status = (err as { status?: number | null }).status
  throw new Error(`${step} thất bại${status != null ? ` (mã thoát ${status})` : ''}.`)
}

/** `gunzip -t`: đọc hết file nén, ném lỗi nếu cắt cụt/hỏng — không ghi gì ra đĩa hay CSDL. */
export async function assertGzipIntact(localPath: string): Promise<void> {
  // Đưa qua stdin: gunzip từ chối đường dẫn không có đuôi .gz, còn ở đây loại file nhận bằng nội dung.
  // Chạy bất đồng bộ: execFileSync hoãn SIGTERM/SIGHUP tới sau bước DROP dù người vận hành đã bảo dừng.
  const input = fs.openSync(localPath, 'r')
  const gunzip = spawn('gunzip', ['-t'], { stdio: [input, 'ignore', 'ignore'] })
  fs.closeSync(input) // tiến trình con đã giữ bản sao của descriptor
  const code = await exitCodeOf(gunzip).catch(() => null)
  if (code !== 0) {
    throw new Error(
      `File backup "${localPath}" hỏng hoặc tải dở (gunzip -t lỗi) — KHÔNG đụng tới database.`,
    )
  }
}

/**
 * gunzip | psql — giống hệt cách pg_dump tạo ra file (cron: pg_dump ... | gzip), xem
 * docs/setup-postgresql-vps.md mục 7. KHÔNG qua shell: Node chạy hai tiến trình và nối ống
 * stdout → stdin, nên đường dẫn/URL không bao giờ bị diễn giải thành lệnh (CodeQL). Kiểm mã thoát
 * của CẢ HAI (tương đương `pipefail`) + `ON_ERROR_STOP=1` để câu SQL lỗi đầu tiên dừng psql —
 * thiếu hai điều này, restore từng báo thành công sau dump lỗi (audit 2026-10-26, AUD-DATA-002).
 */
export async function runRestorePipeline(localPath: string, targetUrl: string): Promise<void> {
  const input = fs.openSync(localPath, 'r')
  const gunzip = spawn('gunzip', ['-c'], { stdio: [input, 'pipe', 'inherit'] })
  fs.closeSync(input) // tiến trình con đã giữ bản sao của descriptor
  const psql = spawn('psql', ['-X', '-v', 'ON_ERROR_STOP=1', targetUrl], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  // psql dừng sớm (ON_ERROR_STOP) → gunzip ghi vào ống đã đóng (EPIPE). Mã thoát của hai tiến
  // trình đã báo lỗi đầy đủ; nuốt riêng sự kiện EPIPE để nó không thành lỗi chưa bắt.
  psql.stdin.on('error', () => {})
  gunzip.stdout!.pipe(psql.stdin)
  // Khi psql đã thoát, `pipe` tự gỡ nên KHÔNG ai đọc stdout của gunzip nữa → gunzip kẹt ở lệnh ghi
  // và không bao giờ thoát (treo với dump lớn lỗi ở đầu). Đóng đầu đọc để gunzip nhận EPIPE và dừng.
  psql.once('close', () => gunzip.stdout!.destroy())

  let codes: [number | null, number | null]
  try {
    codes = await Promise.all([exitCodeOf(gunzip), exitCodeOf(psql)])
  } catch {
    // Lỗi spawn (thiếu gunzip/psql trên PATH) — không chuyển tiếp lỗi gốc vì nó mang theo đối số.
    throw new Error('Nạp dump (gunzip | psql) thất bại: không chạy được gunzip hoặc psql.')
  }
  const [gzCode, pgCode] = codes
  if (pgCode !== 0) throw new Error(`Nạp dump (psql) thất bại (mã thoát ${pgCode ?? 'tín hiệu'}).`)
  if (gzCode !== 0) {
    throw new Error(`Giải nén dump (gunzip) thất bại (mã thoát ${gzCode ?? 'tín hiệu'}).`)
  }
}

function exitCodeOf(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => resolve(code))
  })
}

/** Kiểm dữ liệu sau restore: cùng điều kiện với verify-pg-backup.sh. Không tính lại toàn bộ bảng phụ. */
export function verifyRestoredDatabase(targetUrl: string): number {
  let out: string
  try {
    out = execFileSync(
      'psql',
      [
        '-X',
        '-v',
        'ON_ERROR_STOP=1',
        '-At',
        '-c',
        `select (select count(*) from public.users),
              exists (select 1 from public.profiles),
              exists (select 1 from public.app_settings);`,
        targetUrl,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    ).trim()
  } catch (err) {
    rethrowWithoutCommand(err, 'Kiểm ba bảng lõi sau restore')
  }
  const match = /^(\d+)\|([tf])\|([tf])$/.exec(out)
  if (!match || !Number.isSafeInteger(Number(match[1]))) {
    throw new Error('Kết quả kiểm tra ba bảng lõi sau khôi phục không hợp lệ.')
  }
  const users = Number(match[1])
  if (users === 0) throw new Error('Bảng public.users rỗng sau khôi phục.')
  if (match[2] !== 't') throw new Error('Bảng public.profiles rỗng sau khôi phục.')
  if (match[3] !== 't') throw new Error('Bảng public.app_settings rỗng sau khôi phục.')
  return users
}

async function main(): Promise<void> {
  if (hasFlag('list')) return cmdList()
  if (hasFlag('download')) return cmdDownload()

  const targetDb = getArg('restore-into')
  if (targetDb) return cmdRestoreInto(targetDb)

  console.log(
    'Cách dùng:\n' +
      '  npm run restore:r2 -- --list\n' +
      '  npm run restore:r2 -- --download [--key <tên-file>] [--out <đường-dẫn>]\n' +
      '  npm run restore:r2 -- --download --from-file <file.sql.gz.enc> [--out <đường-dẫn>]\n' +
      '  npm run restore:r2 -- --restore-into <ten_database> [--key <tên-file>] --yes\n' +
      '  npm run restore:r2 -- --restore-into <ten_database> --from-file <file.sql.gz|.enc> --yes\n' +
      'Xem chi tiết trong comment đầu file scripts/restore-pg-from-r2.ts.',
  )
}

const isMainModule = process.argv[1] && import.meta.url === `file://${process.argv[1]}`
if (isMainModule) {
  main().catch((err) => {
    console.error('[restore:r2] ❌ Lỗi:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
