// @vitest-environment node
// Lệnh sao lưu trong tài liệu được người vận hành chép nguyên văn vào máy chủ, nên chạy thử đúng dòng
// đó: cron `pg_dump` hằng đêm (với `pg_dump` giả lành/lỗi) và cách nạp passphrase.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { gunzipSync } from 'node:zlib'

const CRON_DOCS = [
  'docs/setup-postgresql-vps.md',
  'docs/runbook-dung-vps-moi-tu-dau.md',
  'docs/huong-dan-tu-host-scale-50k.md',
]
const PASSPHRASE_DOCS = [
  'docs/setup-postgresql-vps.md',
  'docs/runbook-dung-vps-moi-tu-dau.md',
  'docs/deploy-vps-ubuntu.md',
  'docs/ke-hoach-khoi-phuc-su-co-server.md',
  'docs/kiem-thu-restore-into-staging.md',
  'docs/runbook-platform-v2-production-deployment.md',
]
const readLines = (doc: string) => fs.readFileSync(doc, 'utf8').split('\n')

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-docs-'))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe.each(CRON_DOCS)('cron pg_dump trong %s', (doc) => {
  function runCronLine(pgDump: string) {
    const lines = readLines(doc).filter((line) => /^\d+ \d+ \* \* \* .*pg_dump /.test(line))
    expect(lines).toHaveLength(1)
    const command = lines[0]!.replace(/^(\S+ ){5}/, '')
    expect(command).not.toMatch(/(^|[^\\])%/) // `%` trần bị cron đổi thành xuống dòng

    const backups = path.join(dir, 'backups')
    const bin = path.join(dir, 'bin')
    for (const d of [backups, bin]) fs.mkdirSync(d)
    fs.writeFileSync(path.join(bin, 'pg_dump'), `#!/bin/sh\n${pgDump}\n`, { mode: 0o755 })
    const old = path.join(backups, 'dhcb_20200101.sql.gz')
    fs.writeFileSync(old, 'cu')
    fs.utimesSync(old, new Date('2020-01-01'), new Date('2020-01-01'))

    // Cron bỏ dấu `\` trước `%` rồi trao cả dòng cho `sh -c`.
    const run = spawnSync(
      '/bin/sh',
      ['-c', command.replaceAll('\\%', '%').replaceAll('/var/backups', backups)],
      { env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` } },
    )
    const log = fs.readFileSync(path.join(backups, 'pg-dump.log'), 'utf8')
    const files = fs.readdirSync(backups).filter((name) => name !== 'pg-dump.log')
    return { status: run.status, log, files, backups }
  }

  it('dump lành: có đúng một bản mới đọc được, bản quá hạn được dọn', () => {
    const { status, log, files, backups } = runCronLine('echo "select 1;"')
    expect(status).toBe(0)
    expect(log).toContain('Dump xong: ')
    expect(files).toEqual([expect.stringMatching(/^dhcb_\d{8}\.sql\.gz$/)])
    expect(gunzipSync(fs.readFileSync(path.join(backups, files[0]!))).toString()).toBe(
      'select 1;\n',
    )
  })

  it('pg_dump lỗi giữa chừng: thoát mã khác 0, không để lại dump dở, giữ bản cũ', () => {
    const { status, log, files } = runCronLine('echo "select"; echo "mat ket noi" >&2; exit 1')
    expect(status).not.toBe(0)
    expect(log).toMatch(/mat ket noi[\s\S]*Dump LỖI: /)
    expect(files).toEqual(['dhcb_20200101.sql.gz'])
  })
})

describe.each(PASSPHRASE_DOCS)('nạp passphrase trong %s', (doc) => {
  it('chỉ nạp trong cặp ngoặc, để lệnh pm2 chạy sau đó không nhận được', () => {
    let depth = 0
    let loads = 0
    const leaks: string[] = []
    for (const line of readLines(doc)) {
      const text = line.trim()
      if (text.startsWith('```')) depth = 0
      else if (text === '(') depth++
      else if (text === ')') depth--
      else if (
        /^(set -a; \. \/root\/\.dhcb-cron-env|read -\w+ .*ENV_BACKUP_PASSPHRASE)/.test(text)
      ) {
        loads++
        if (depth === 0) leaks.push(text)
      }
    }
    expect(loads).toBeGreaterThan(0)
    expect(leaks).toEqual([])
  })
})
