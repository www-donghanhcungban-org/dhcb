// @vitest-environment node
// Trọn vòng backup:r2 → restore:r2 với bản mã hoá: S3Client thật nói chuyện với R2 giả trên
// 127.0.0.1, `psql` trên PATH là script giả ghi lại từng lệnh, `gunzip` là bản thật của máy.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import { createRequire } from 'node:module'
import * as os from 'node:os'
import * as path from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import {
  filesNeedingUpload,
  keysToPrune,
  parseMaxDumpAgeHours,
  planUploads,
  runBackup,
  type BackupOptions,
} from './backup-pg-to-r2'
import { encryptedSize } from './lib/backupCrypto'
import { startFakeR2 } from './lib/backupR2.unitFixtures'
import { downloadDump, restoreDump } from './restore-pg-from-r2'

const DAY = 86_400_000
const PASS = 'passphrase-thu-nghiem'
const BUCKET = 'sao-luu'
const PSQL_URL = 'postgres://postgres:s3cret-pass@127.0.0.1:5432/postgres'
// Không nén được: từng đoạn của dump gzip vẫn dò ra được nếu lọt lên R2.
const SQL = `select '${randomBytes(150_000).toString('base64')}';\n`
const DUMP = gzipSync(SQL)

let dir: string
let backupDir: string
let work: string
let r2: Awaited<ReturnType<typeof startFakeR2>>
let output: string
let originalPath: string | undefined
let originalCwd: string

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-e2e-'))
  backupDir = path.join(dir, 'backups')
  work = path.join(dir, 'cwd')
  const bin = path.join(dir, 'bin')
  for (const d of [backupDir, work, bin]) fs.mkdirSync(d)
  fs.writeFileSync(
    path.join(bin, 'psql'),
    '#!/usr/bin/env bash\n' +
      'printf "%s\\n" "$*" >> "$FAKE_PSQL_LOG"\n' +
      'case "$*" in\n' +
      '  *"count(*)"*) printf "17|t|t" ;;\n' +
      '  *" -c "*) ;;\n' +
      '  *) cat > "$FAKE_PSQL_STDIN"; exit "${FAKE_PSQL_EXIT:-0}" ;;\n' +
      'esac\n',
    { mode: 0o755 },
  )
  originalPath = process.env.PATH
  originalCwd = process.cwd()
  process.env.PATH = `${bin}${path.delimiter}${originalPath ?? ''}`
  process.env.FAKE_PSQL_LOG = path.join(dir, 'psql.log')
  process.env.FAKE_PSQL_STDIN = path.join(dir, 'psql.sql')
  process.chdir(work)
  output = ''
  for (const method of ['log', 'warn'] as const)
    vi.spyOn(console, method).mockImplementation(
      (...args) => void (output += args.join(' ') + '\n'),
    )
  vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  r2 = await startFakeR2(BUCKET)
})

afterEach(async () => {
  vi.restoreAllMocks()
  process.chdir(originalCwd)
  process.env.PATH = originalPath
  for (const key of ['FAKE_PSQL_LOG', 'FAKE_PSQL_STDIN', 'FAKE_PSQL_EXIT']) delete process.env[key]
  await r2.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

function addDump(name: string, content = DUMP, ageDays = 0): void {
  const file = path.join(backupDir, name)
  fs.writeFileSync(file, content)
  const time = new Date(Date.now() - ageDays * DAY - 1000)
  fs.utimesSync(file, time, time)
}
function putRemote(name: string, body: Buffer, ageDays: number): void {
  r2.objects.set(`pg-backups/${name}`, { body, lastModified: new Date(Date.now() - ageDays * DAY) })
}
function backup(options: Partial<BackupOptions> = {}): Promise<void> {
  return runBackup(r2.client, {
    bucket: BUCKET,
    backupDir,
    keepDays: 30,
    maxDumpAgeHours: 36,
    dryRun: false,
    passphrase: PASS,
    ...options,
  })
}
function remoteSource(key?: string) {
  return { client: r2.client, bucket: BUCKET, key }
}
function restore(
  source: Parameters<typeof restoreDump>[0],
  passphrase: string | undefined = PASS,
): Promise<void> {
  return restoreDump(source, { targetDb: 'dhcb_thu', psqlUrl: PSQL_URL, passphrase })
}
const psqlLog = () =>
  fs.existsSync(process.env.FAKE_PSQL_LOG!)
    ? fs.readFileSync(process.env.FAKE_PSQL_LOG!, 'utf8')
    : ''

function expectDatabaseUntouched(): void {
  expect(psqlLog()).toBe('')
  expect(fs.readdirSync(work)).toEqual([]) // không còn thư mục tạm hay bản rõ nào
}
async function encryptedBlob(content = DUMP, pass = PASS): Promise<Buffer> {
  addDump('mau.sql.gz', content)
  await backup({ passphrase: pass })
  const blob = r2.objects.get('pg-backups/mau.sql.gz.enc')!.body
  r2.objects.clear()
  r2.puts.length = 0
  fs.rmSync(path.join(backupDir, 'mau.sql.gz'))
  return blob
}

describe('hàm thuần cho hai loại bản sao', () => {
  const local = [{ name: 'a.sql.gz', size: 100 }]
  const encKey = 'pg-backups/a.sql.gz.enc'

  it('có passphrase: bản rõ cùng ngày trên R2 không được tính là đã sao lưu', () => {
    const remote = new Map([['pg-backups/a.sql.gz', 100]])
    const items = filesNeedingUpload(planUploads(local, remote, true), remote, 'pg-backups/')
    expect(items).toMatchObject([
      { name: 'a.sql.gz.enc', size: encryptedSize(100), encrypted: true },
    ])
  })
  it('bản mã hoá đúng kích thước → bỏ qua; dở dang → đưa lại', () => {
    const done = new Map([[encKey, encryptedSize(100)]])
    expect(filesNeedingUpload(planUploads(local, done, true), done, 'pg-backups/')).toEqual([])
    const partial = new Map([[encKey, 100]])
    expect(
      filesNeedingUpload(planUploads(local, partial, true), partial, 'pg-backups/'),
    ).toHaveLength(1)
  })
  it('thiếu passphrase nhưng R2 đã có bản mã hoá đủ → không đẩy thêm bản rõ', () => {
    const remote = new Map([[encKey, encryptedSize(100)]])
    expect(filesNeedingUpload(planUploads(local, remote, false), remote, 'pg-backups/')).toEqual([])
  })
  it('dọn hạn nhận cả hai đuôi, bỏ qua tệp lạ', () => {
    const now = Date.now()
    const old = new Date(now - 40 * DAY)
    const objects = ['a.sql.gz', 'b.sql.gz.enc', 'c.enc', 'd.sql.gz.enc.bak', 'x/e.sql.gz.enc'].map(
      (name) => ({ key: `pg-backups/${name}`, lastModified: old }),
    )
    expect(keysToPrune(objects, 30, now)).toEqual([]) // không có bản mới → giữ hết
    objects.push({ key: 'pg-backups/moi.sql.gz.enc', lastModified: new Date(now) })
    expect(keysToPrune(objects, 30, now)).toEqual([
      'pg-backups/a.sql.gz',
      'pg-backups/b.sql.gz.enc',
    ])
  })
})

describe('backup:r2 — thứ thật sự gửi đi', () => {
  it('có passphrase: chỉ gửi .enc, không lọt byte nào của dump rõ, Content-Length khớp', async () => {
    addDump('dhcb_20261224.sql.gz', gzipSync(SQL + 'x'), 1)
    addDump('dhcb_20261225.sql.gz')
    await backup()
    expect(r2.puts.map((p) => p.key)).toEqual([
      'pg-backups/dhcb_20261224.sql.gz.enc',
      'pg-backups/dhcb_20261225.sql.gz.enc',
    ])
    for (const put of r2.puts) {
      expect(put.contentLength).toBe(put.body.length)
      for (let i = 0; i + 16 <= DUMP.length; i += 16)
        if (put.body.includes(DUMP.subarray(i, i + 16))) expect.fail(`lọt đoạn rõ ở byte ${i}`)
    }
    expect(r2.puts[1]!.body.length).toBe(encryptedSize(DUMP.length))
    expect(output).not.toContain('CẢNH BÁO')

    await backup() // chạy lại: không gửi gì thêm
    expect(r2.puts).toHaveLength(2)
  })

  it('không passphrase: vẫn sao lưu bản rõ như cũ và cảnh báo', async () => {
    addDump('dhcb_20261225.sql.gz')
    await backup({ passphrase: undefined })
    expect(r2.puts).toHaveLength(1)
    expect(r2.puts[0]).toMatchObject({
      key: 'pg-backups/dhcb_20261225.sql.gz',
      contentLength: DUMP.length,
    })
    expect(r2.puts[0]!.body.equals(DUMP)).toBe(true)
    expect(output).toMatch(/CẢNH BÁO[\s\S]*KHÔNG ĐƯỢC MÃ HOÁ/)
  })

  it('dry-run không gửi, không xoá', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    addDump('dhcb_20261225.sql.gz')
    await backup({ dryRun: true })
    expect([r2.puts, r2.deleted]).toEqual([[], []])
  })

  it('gzip hỏng → dừng trước khi gửi', async () => {
    addDump('dhcb_20261225.sql.gz', DUMP.subarray(0, -5))
    await expect(backup()).rejects.toThrow()
    expect(r2.puts).toEqual([])
  })

  it('một dump hỏng, một dump rỗng → dump lành vẫn lên R2, lỗi nêu tên tệp, không dọn hạn', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    addDump('dhcb_20261223.sql.gz', DUMP.subarray(0, -5), 2)
    addDump('dhcb_20261224.sql.gz', gzipSync(''), 1)
    addDump('dhcb_20261225.sql.gz')
    const error = await backup().then(
      () => '',
      (err: Error) => err.message,
    )
    expect(r2.puts.map((p) => p.key)).toEqual(['pg-backups/dhcb_20261225.sql.gz.enc'])
    expect(error).toContain('dhcb_20261223.sql.gz')
    expect(error).toMatch(/dhcb_20261224\.sql\.gz[^;]*rỗng/)
    expect(error).not.toContain('dhcb_20261225')
    expect(r2.deleted).toEqual([])
    expect(output).not.toContain('✅')
  })

  it('một mục .sql.gz không đọc được thông tin → dump lành vẫn lên R2, lỗi nêu tên, không dọn hạn', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    fs.symlinkSync(path.join(dir, 'khong-ton-tai'), path.join(backupDir, 'moi-nhat.sql.gz'))
    addDump('dhcb_20261225.sql.gz')
    await expect(backup()).rejects.toThrow(
      /1 dump[\s\S]*moi-nhat\.sql\.gz[\s\S]*upload 1 dump lành/,
    )
    expect(r2.puts.map((p) => p.key)).toEqual(['pg-backups/dhcb_20261225.sql.gz.enc'])
    expect(r2.deleted).toEqual([])
    expect(output).not.toContain('✅')
  })

  it('dump đã có trên R2 nhưng bản cục bộ hỏng → báo lỗi có tên tệp, không dọn hạn', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    addDump('dhcb_20261225.sql.gz')
    await backup({ keepDays: 0 })
    addDump('dhcb_20261225.sql.gz', Buffer.alloc(DUMP.length))
    await expect(backup()).rejects.toThrow(/dhcb_20261225\.sql\.gz/)
    expect(r2.deleted).toEqual([])
  })

  it('đưa lên theo giờ tạo dump, không theo tên: bản mới nhất nằm sau cùng', async () => {
    addDump('dhcb_truoc-deploy-20261220-0900.sql.gz', gzipSync('select 20;\n'), 5)
    addDump('dhcb_20261225.sql.gz')
    await backup()
    expect(r2.puts.map((p) => p.key)).toEqual([
      'pg-backups/dhcb_truoc-deploy-20261220-0900.sql.gz.enc',
      'pg-backups/dhcb_20261225.sql.gz.enc',
    ])
    await restore(remoteSource())
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
  })

  it('R2 lỗi → dừng cả lượt: đưa bản mới lên trước rồi bù bản cũ sẽ đảo thứ tự mới/cũ', async () => {
    addDump('dhcb_20261224.sql.gz', DUMP, 1)
    addDump('dhcb_20261225.sql.gz')
    const send = r2.client.send.bind(r2.client) as (...args: unknown[]) => unknown
    let puts = 0
    vi.spyOn(r2.client, 'send').mockImplementation(((...args: unknown[]) => {
      if ((args[0] as { constructor: { name: string } }).constructor.name !== 'PutObjectCommand')
        return send(...args)
      puts++
      return Promise.reject(new Error('R2 từ chối'))
    }) as never)
    await expect(backup()).rejects.toThrow('R2 từ chối')
    expect(puts).toBe(1)
  })

  it('tệp nguồn ngắn đi giữa chừng → báo lỗi, không treo, không để object dở, làm tiếp dump sau', async () => {
    const name = 'dhcb_20261224.sql.gz'
    addDump(name, DUMP, 1)
    addDump('dhcb_20261225.sql.gz')
    const send = r2.client.send.bind(r2.client) as (...args: unknown[]) => unknown
    vi.spyOn(r2.client, 'send').mockImplementation(((...args: unknown[]) => {
      if ((args[0] as { constructor: { name: string } }).constructor.name === 'PutObjectCommand')
        fs.truncateSync(path.join(backupDir, name), 1000)
      return send(...args)
    }) as never)
    await expect(backup()).rejects.toThrow(/dhcb_20261224\.sql\.gz[\s\S]*thay đổi kích thước/)
    expect([...r2.objects.keys()]).toEqual(['pg-backups/dhcb_20261225.sql.gz.enc'])
  }, 10_000)
})

describe('dọn hạn trên R2 lẫn hai loại', () => {
  it('có bản mã hoá mới đối chiếu được: xoá cả hai loại quá hạn, giữ bản rõ còn hạn', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    putRemote('cu2.sql.gz.enc', DUMP, 35)
    putRemote('con-han.sql.gz', DUMP, 5)
    addDump('dhcb_20261225.sql.gz')
    await backup()
    expect(r2.deleted.sort()).toEqual(['pg-backups/cu.sql.gz', 'pg-backups/cu2.sql.gz.enc'])
    expect([...r2.objects.keys()].sort()).toEqual([
      'pg-backups/con-han.sql.gz',
      'pg-backups/dhcb_20261225.sql.gz.enc',
    ])
  })
  it('dump còn trong ngưỡng tuổi nhưng quá BACKUP_KEEP_DAYS → không xoá gì', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    addDump('dhcb_20261101.sql.gz', DUMP, 35)
    await backup({ maxDumpAgeHours: 1000 })
    expect(r2.deleted).toEqual([])
    expect(output).toContain('chưa đối chiếu được bản mới')
  })
})

describe('pg_dump hỏng nhiều đêm: dump cục bộ mới nhất đã quá cũ', () => {
  const lastError = (options?: Partial<BackupOptions>) =>
    backup(options).then(
      () => '',
      (err: Error) => err.message,
    )

  it('vẫn đưa dump lành lên rồi mới báo lỗi nêu tên và tuổi, không dọn hạn', async () => {
    putRemote('cu.sql.gz', DUMP, 40)
    addDump('dhcb_20261221.sql.gz', DUMP, 4)
    addDump('dhcb_20261222.sql.gz', DUMP, 3)
    const error = await lastError()
    expect(error).toMatch(/"dhcb_20261222\.sql\.gz" đã cũ 72 giờ[\s\S]*36 giờ/)
    expect(error).toContain('Đã upload 2 dump lành')
    expect(r2.puts).toHaveLength(2)
    expect(r2.deleted).toEqual([])
    expect(output).not.toContain('✅')

    // Đêm sau: mọi dump đã có trên R2, vẫn phải lỗi chứ không ✅.
    expect(await lastError()).toContain('dhcb_20261222.sql.gz')
    expect(r2.puts).toHaveLength(2)
    expect(r2.deleted).toEqual([])
    expect(output).not.toContain('✅')
  })

  it('tuổi tính theo giờ sửa tệp: tên không ngày, tên mang ngày mới hơn đều không đánh lừa', async () => {
    addDump('truoc-nang-cap.sql.gz', DUMP, 10)
    addDump('dhcb_20991231.sql.gz', DUMP, 5)
    addDump('a-thu-cong.sql.gz', DUMP, 2)
    expect(await lastError()).toMatch(/"a-thu-cong\.sql\.gz" đã cũ 48 giờ/)
    addDump('khong-ngay.sql.gz') // dump vừa tạo, tên không ngày: đủ chứng minh pg_dump còn chạy
    await backup()
    expect(output).toContain('✅')
  })

  it('giờ sửa ở tương lai không được tính là dump mới', async () => {
    addDump('dhcb_20261221.sql.gz', DUMP, 4)
    addDump('lech-gio.sql.gz', DUMP, -400)
    expect(await lastError()).toMatch(/"dhcb_20261221\.sql\.gz" đã cũ 96 giờ/)
    fs.rmSync(path.join(backupDir, 'dhcb_20261221.sql.gz'))
    expect(await lastError()).toMatch(/không có dump nào có giờ tạo hợp lệ/i)
  })

  it('một đêm thiếu dump (còn trong ngưỡng) → vẫn ✅; ngưỡng chỉnh được', async () => {
    addDump('dhcb_20261224.sql.gz', DUMP, 1)
    await backup()
    expect(output).toContain('✅')
    expect(await lastError({ maxDumpAgeHours: 20 })).toMatch(/đã cũ 24 giờ[\s\S]*20 giờ/)
  })

  it('vừa có dump hỏng vừa quá cũ → báo cả hai', async () => {
    addDump('dhcb_20261221.sql.gz', DUMP, 4)
    addDump('dhcb_20261222.sql.gz', DUMP.subarray(0, -5), 3)
    const error = await lastError()
    expect(error).toMatch(/1 dump trong[\s\S]*dhcb_20261222\.sql\.gz/)
    expect(error).toMatch(/đã cũ 72 giờ/)
    expect(r2.puts).toHaveLength(1)
  })

  it('--dry-run cũng nói rõ, không gửi gì', async () => {
    addDump('dhcb_20261222.sql.gz', DUMP, 3)
    const error = await lastError({ dryRun: true })
    expect(error).toMatch(/"dhcb_20261222\.sql\.gz" đã cũ 72 giờ/)
    expect(error).toContain('(dry-run) sẽ upload 1 dump lành')
    expect(r2.puts).toEqual([])
  })

  it('BACKUP_MAX_AGE_HOURS: bỏ trống dùng 36, giá trị sai báo lỗi nêu tên biến', () => {
    expect([undefined, '', ' '].map(parseMaxDumpAgeHours)).toEqual([36, 36, 36])
    expect(['20', '1.5'].map(parseMaxDumpAgeHours)).toEqual([20, 1.5])
    for (const raw of ['0', '-1', '36h', 'abc', 'NaN', 'Infinity', '1,5'])
      expect(() => parseMaxDumpAgeHours(raw), raw).toThrow(/BACKUP_MAX_AGE_HOURS/)
  })
})

describe('restore:r2 --restore-into', () => {
  it('trọn vòng qua R2: nạp đúng SQL gốc sau khi DROP/CREATE, không để lại tệp tạm', async () => {
    addDump('dhcb_20261225.sql.gz')
    await backup()
    await restore(remoteSource())
    const calls = psqlLog().trim().split('\n')
    expect(calls[0]).toContain('drop database if exists dhcb_thu;')
    expect(calls[1]).toContain('create database dhcb_thu;')
    expect(calls[2]).toMatch(/\/dhcb_thu$/)
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
    expect(fs.readdirSync(work)).toEqual([])
  })

  it('bản rõ cũ trên R2 vẫn khôi phục được, không cần passphrase', async () => {
    putRemote('cu.sql.gz', DUMP, 1)
    await restoreDump(remoteSource(), {
      targetDb: 'dhcb_thu',
      psqlUrl: PSQL_URL,
      passphrase: undefined,
    })
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
    expect(fs.readdirSync(work)).toEqual([])
  })

  it('bản đưa lên sau cùng lại mang ngày cũ hơn → từ chối, đòi --key', async () => {
    putRemote('dhcb_20261222.sql.gz.enc', await encryptedBlob(gzipSync('select 22;\n')), 0)
    putRemote('dhcb-2026-12-23.sql.gz', gzipSync('select 23;\n'), 1)
    putRemote('dhcb_20261224.sql.gz', DUMP, 2)
    await expect(restore(remoteSource())).rejects.toThrow(/--key dhcb_20261224\.sql\.gz(?!\.enc)/)
    expectDatabaseUntouched()

    await restore(remoteSource('dhcb_20261224.sql.gz'))
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
    // Chỉ đích danh bản cũ là quyết định của người vận hành: không chặn.
    await restore(remoteSource('dhcb_20261222.sql.gz.enc'))
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe('select 22;\n')
  })

  it.each([
    ['cùng ngày', 'dhcb_truoc-deploy-20261225-0900.sql.gz', 'dhcb_20261225.sql.gz'],
    ['không bản nào mang ngày', 'thu-cong.sql.gz', 'truoc-nang-cap.sql.gz'],
    ['dãy số không phải ngày', 'dhcb_20261225.sql.gz', 'dump-1798156800000.sql.gz'],
  ])('%s → lấy bản đưa lên sau cùng như thường', async (_ten, newest, older) => {
    putRemote(newest, DUMP, 0)
    putRemote(older, gzipSync('select 1;\n'), 1)
    await restore(remoteSource())
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
  })

  // Bản không mang ngày từng được chọn như thường. Không so được nó với bản có ngày: một dump cũ đưa
  // lại lên R2 (bản trước đó hết hạn) sẽ thành "mới nhất" và ghi đè database bằng dữ liệu cũ.
  it('bản sau cùng không có ngày trong tên mà bản khác có → từ chối, đòi --key', async () => {
    putRemote('truoc-nang-cap.sql.gz', gzipSync('select 40;\n'), 0)
    putRemote('dhcb_20261223.sql.gz', gzipSync('select 23;\n'), 1)
    putRemote('dhcb_20261224.sql.gz', DUMP, 2)
    await expect(restore(remoteSource())).rejects.toThrow(
      /truoc-nang-cap[\s\S]*không có ngày[\s\S]*--key dhcb_20261224\.sql\.gz/,
    )
    expectDatabaseUntouched()
    await restore(remoteSource('truoc-nang-cap.sql.gz'))
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe('select 40;\n')
  })

  it('--from-file nhận loại tệp bằng nội dung dù đuôi sai, giữ nguyên tệp của người dùng', async () => {
    const enc = path.join(dir, 'ma-hoa.sql.gz')
    const plain = path.join(dir, 'ro.enc')
    fs.writeFileSync(enc, await encryptedBlob())
    fs.writeFileSync(plain, DUMP)
    for (const file of [enc, plain]) {
      fs.rmSync(process.env.FAKE_PSQL_STDIN!, { force: true })
      await restore({ fromFile: file })
      expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
      expect(fs.existsSync(file)).toBe(true)
    }
    expect(fs.readdirSync(work)).toEqual([])
  })

  const flip = (offset: number) => (blob: Buffer) => {
    blob[offset < 0 ? blob.length + offset : offset]! ^= 1
    return blob
  }
  it.each<[string, (blob: Buffer) => Buffer]>([
    ['cụt', (b) => b.subarray(0, -1000)],
    ['chỉ còn header', (b) => b.subarray(0, 36)],
    ['sửa magic', flip(0)],
    ['sửa salt', flip(10)],
    ['sửa thân', flip(500)],
    ['sửa tag', flip(-1)],
  ])('bản mã hoá %s → dừng, database còn nguyên, không sót tệp', async (_ten, damage) => {
    putRemote('hong.sql.gz.enc', damage(await encryptedBlob()), 0)
    await expect(restore(remoteSource())).rejects.toThrow(/KHÔNG đụng tới database/)
    expectDatabaseUntouched()
  })

  it('sai passphrase → dừng, database còn nguyên', async () => {
    putRemote('a.sql.gz.enc', await encryptedBlob(), 0)
    await expect(restore(remoteSource(), 'sai')).rejects.toThrow(/sai ENV_BACKUP_PASSPHRASE/)
    expectDatabaseUntouched()
  })

  it.each(['a.sql.gz.enc', 'a.sql.gz'])('thiếu passphrase với bản mã hoá tên %s', async (name) => {
    putRemote(name, await encryptedBlob(), 0)
    await expect(
      restoreDump(remoteSource(), { targetDb: 'x', psqlUrl: PSQL_URL, passphrase: undefined }),
    ).rejects.toThrow(/thiếu ENV_BACKUP_PASSPHRASE/)
    expectDatabaseUntouched()
  })

  it('giải mã đúng nhưng ruột không phải gzip lành → vẫn dừng trước DROP', async () => {
    // Bản sao lưu luôn được kiểm gzip trước khi gửi, nên phải mã hoá thẳng để dựng ca này.
    const { createEncryptedStream } = await import('./lib/backupCrypto')
    const bad = path.join(dir, 'bad.gz')
    fs.writeFileSync(bad, DUMP.subarray(0, -5))
    const chunks: Buffer[] = []
    for await (const c of createEncryptedStream(bad, DUMP.length - 5, PASS)) chunks.push(c)
    putRemote('a.sql.gz.enc', Buffer.concat(chunks), 0)
    await expect(restore(remoteSource())).rejects.toThrow(/gunzip -t lỗi/)
    expectDatabaseUntouched()
  })

  it('psql lỗi khi đang nạp → ném lỗi, không để lại bản rõ', async () => {
    putRemote('a.sql.gz.enc', await encryptedBlob(), 0)
    process.env.FAKE_PSQL_EXIT = '3'
    await expect(restore(remoteSource())).rejects.toThrow(/mã thoát 3/)
    expect(fs.readdirSync(work)).toEqual([])
  })
})

describe('restore:r2 --download', () => {
  it('có passphrase: ra .sql.gz đã giải mã, quyền 0600', async () => {
    putRemote('a.sql.gz.enc', await encryptedBlob(), 0)
    const out = await downloadDump(remoteSource(), { passphrase: PASS })
    expect(fs.readdirSync(work)).toEqual(['a.sql.gz'])
    expect(fs.readFileSync(out).equals(DUMP)).toBe(true)
    expect(fs.statSync(out).mode & 0o777).toBe(0o600)
  })

  it('thiếu passphrase: giữ .enc và chỉ cách giải mã; lệnh được chỉ chạy đúng', async () => {
    const blob = await encryptedBlob()
    putRemote('a.sql.gz.enc', blob, 0)
    const enc = await downloadDump(remoteSource(), { passphrase: undefined })
    expect(fs.readdirSync(work)).toEqual(['a.sql.gz.enc'])
    expect(fs.readFileSync(enc).equals(blob)).toBe(true)
    expect(output).toContain('--download --from-file')

    const out = await downloadDump({ fromFile: enc }, { passphrase: PASS })
    expect(fs.readFileSync(out).equals(DUMP)).toBe(true)
    expect(fs.existsSync(enc)).toBe(true)
  })

  it('sai passphrase: báo lỗi, chỉ giữ bản mã hoá, không đụng file kết quả đang có', async () => {
    putRemote('a.sql.gz.enc', await encryptedBlob(), 0)
    fs.writeFileSync(path.join(work, 'a.sql.gz'), 'bản tải trước')
    await expect(downloadDump(remoteSource(), { passphrase: 'sai' })).rejects.toThrow(
      /Bản mã hoá giữ ở/,
    )
    expect(fs.readdirSync(work).sort()).toEqual(['a.sql.gz', 'a.sql.gz.enc'])
    expect(fs.readFileSync(path.join(work, 'a.sql.gz'), 'utf8')).toBe('bản tải trước')
  })

  it('bản rõ cũ và --out', async () => {
    putRemote('cu.sql.gz', DUMP, 1)
    const target = path.join(dir, 'ket-qua.sql.gz')
    await downloadDump(remoteSource('cu.sql.gz'), { out: target, passphrase: PASS })
    expect(fs.readFileSync(target).equals(DUMP)).toBe(true)
    expect(fs.readdirSync(work)).toEqual([])
  })

  it('--out là thư mục có sẵn → lưu vào trong đó với tên của bản sao', async () => {
    putRemote('a.sql.gz.enc', await encryptedBlob(), 0)
    const out = path.join(dir, 'thu-muc')
    fs.mkdirSync(out)
    const plain = await downloadDump(remoteSource(), { out, passphrase: PASS })
    expect(plain).toBe(path.join(out, 'a.sql.gz'))
    expect(fs.readFileSync(plain).equals(DUMP)).toBe(true)
    await downloadDump(remoteSource(), { out, passphrase: undefined })
    expect(fs.readdirSync(out).sort()).toEqual(['a.sql.gz', 'a.sql.gz.enc'])
  })

  it('bản đưa lên sau cùng lại mang ngày cũ hơn → vẫn tải nhưng cảnh báo tên bản mới hơn', async () => {
    putRemote('dhcb_20261224.sql.gz', DUMP, 1)
    putRemote('dhcb_20261222.sql.gz', DUMP, 0)
    await downloadDump(remoteSource(), { passphrase: PASS })
    expect(fs.readdirSync(work)).toEqual(['dhcb_20261222.sql.gz'])
    expect(output).toMatch(/CẢNH BÁO[\s\S]*--key dhcb_20261224\.sql\.gz/)
  })

  it('--from-file mà kết quả trùng file nguồn → từ chối, file nguồn còn nguyên', async () => {
    const blob = await encryptedBlob()
    const file = path.join(work, 'x.sql.gz')
    fs.writeFileSync(file, blob)
    await expect(downloadDump({ fromFile: file }, { passphrase: PASS })).rejects.toThrow(/--out/)
    expect(fs.readFileSync(file).equals(blob)).toBe(true)
  })
})

describe('chạy như CLI', () => {
  const require = createRequire(import.meta.url)
  function cli(script: string, args: string[], env: Record<string, string>) {
    return spawnSync(
      process.execPath,
      ['--import', require.resolve('tsx'), path.join(import.meta.dirname, script), ...args],
      {
        cwd: work,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          FAKE_PSQL_LOG: process.env.FAKE_PSQL_LOG,
          FAKE_PSQL_STDIN: process.env.FAKE_PSQL_STDIN,
          ...env,
        } as NodeJS.ProcessEnv,
      },
    )
  }

  it('--require-encryption thiếu passphrase (kể cả rỗng) → thoát mã 1 trước khi nối R2', () => {
    addDump('dhcb_20261225.sql.gz')
    const run = cli('backup-pg-to-r2.ts', ['--require-encryption'], {
      R2_BACKUP_BUCKET: BUCKET,
      BACKUP_DIR: backupDir,
      ENV_BACKUP_PASSPHRASE: '',
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('--require-encryption')
    expect(run.stderr).not.toContain('R2_ACCOUNT_ID')
  }, 30_000)

  it('--require-encryption có passphrase → qua chốt (dừng ở bước khoá R2 vì test không có khoá)', () => {
    addDump('dhcb_20261225.sql.gz')
    const run = cli('backup-pg-to-r2.ts', ['--require-encryption'], {
      R2_BACKUP_BUCKET: BUCKET,
      BACKUP_DIR: backupDir,
      ENV_BACKUP_PASSPHRASE: PASS,
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('R2_ACCOUNT_ID')
  }, 30_000)

  it('BACKUP_MAX_AGE_HOURS sai → thoát mã 1 nêu tên biến, trước khi nối R2', () => {
    addDump('dhcb_20261225.sql.gz')
    const run = cli('backup-pg-to-r2.ts', [], {
      R2_BACKUP_BUCKET: BUCKET,
      BACKUP_DIR: backupDir,
      BACKUP_MAX_AGE_HOURS: '36h',
    })
    expect(run.status).toBe(1)
    expect(run.stderr).toMatch(/BACKUP_MAX_AGE_HOURS="36h"/)
    expect(run.stderr).not.toContain('R2_ACCOUNT_ID')
  }, 30_000)

  it('restore:all chuyển --key cho riêng bước Postgres', () => {
    fs.writeFileSync(
      path.join(dir, 'bin', 'npx'),
      '#!/usr/bin/env bash\nprintf "goi: %s\\n" "$*"\n',
      { mode: 0o755 },
    )
    const args = ['--restore-into', 'dhcb_thu', '--yes', '--key', 'a.sql.gz.enc']
    const run = cli('restore-all-from-r2.ts', args, { ENV_BACKUP_PASSPHRASE: PASS })
    expect(run.status, run.stderr).toBe(0)
    expect(run.stdout.match(/^goi: .*/gm)).toEqual([
      'goi: tsx scripts/restore-env-from-r2.ts',
      'goi: tsx scripts/restore-system-from-r2.ts',
      'goi: tsx scripts/restore-pg-from-r2.ts --restore-into dhcb_thu --yes --key a.sql.gz.enc',
    ])
  }, 30_000)

  it('bị SIGTERM giữa chừng vẫn xoá thư mục tạm chứa bản rõ', async () => {
    const lib = pathToFileURL(path.join(import.meta.dirname, 'lib/restoreSafety.ts')).href
    const code = `import { withPrivateWorkDir } from ${JSON.stringify(lib)}
      setInterval(() => {}, 1000)
      await withPrivateWorkDir(process.cwd(), () => { console.log('san sang'); return new Promise(() => {}) })`
    const child = spawn(
      process.execPath,
      ['--import', require.resolve('tsx'), '--input-type=module', '-e', code],
      { cwd: work, stdio: ['ignore', 'pipe', 'inherit'] },
    )
    const closed = once(child, 'close')
    await once(child.stdout, 'data')
    expect(fs.readdirSync(work)).toHaveLength(1)
    expect(fs.statSync(path.join(work, fs.readdirSync(work)[0]!)).mode & 0o777).toBe(0o700)
    child.kill('SIGTERM')
    expect((await closed)[0]).toBe(1)
    expect(fs.readdirSync(work)).toEqual([])
  }, 30_000)

  it.each(['SIGTERM', 'SIGHUP'] as const)(
    '%s gửi riêng node lúc đang gunzip -t → dừng, không DROP',
    async (signal) => {
      const file = path.join(dir, 'a.sql.gz.enc')
      const marker = path.join(dir, 'dang-kiem')
      fs.writeFileSync(file, await encryptedBlob())
      fs.writeFileSync(
        path.join(dir, 'bin', 'gunzip'),
        `#!/usr/bin/env bash\ncat > /dev/null\ntouch '${marker}'\nsleep 1\n`,
        { mode: 0o755 },
      )
      const child = spawn(
        process.execPath,
        [
          ...['--import', require.resolve('tsx')],
          path.join(import.meta.dirname, 'restore-pg-from-r2.ts'),
          ...['--restore-into', 'dhcb_thu', '--from-file', file, '--yes'],
        ],
        {
          cwd: work,
          stdio: 'ignore',
          env: { ...process.env, RESTORE_PSQL_URL: PSQL_URL, ENV_BACKUP_PASSPHRASE: PASS },
        },
      )
      const closed = once(child, 'close')
      await vi.waitUntil(() => fs.existsSync(marker), { timeout: 20_000, interval: 20 })
      child.kill(signal)
      expect((await closed)[0]).toBe(1)
      expectDatabaseUntouched()
    },
    30_000,
  )

  it('--restore-into --from-file bản mã hoá: đúng passphrase chạy xong, sai thì không gọi psql', async () => {
    const file = path.join(dir, 'a.sql.gz.enc')
    fs.writeFileSync(file, await encryptedBlob())
    const args = ['--restore-into', 'dhcb_thu', '--from-file', file, '--yes']
    const env = { RESTORE_PSQL_URL: PSQL_URL }

    const wrong = cli('restore-pg-from-r2.ts', args, { ...env, ENV_BACKUP_PASSPHRASE: 'sai' })
    expect(wrong.status).toBe(1)
    expect(wrong.stderr).toContain('sai ENV_BACKUP_PASSPHRASE')
    expectDatabaseUntouched()

    const ok = cli('restore-pg-from-r2.ts', args, { ...env, ENV_BACKUP_PASSPHRASE: PASS })
    expect(ok.status, ok.stderr).toBe(0)
    expect(fs.readFileSync(process.env.FAKE_PSQL_STDIN!, 'utf8')).toBe(SQL)
    expect(ok.stdout + ok.stderr).not.toMatch(/s3cret-pass|passphrase-thu-nghiem/)
  }, 60_000)
})
