// @vitest-environment node
// Lệnh sao lưu trong tài liệu được người vận hành chép nguyên văn vào máy chủ, nên chạy thử đúng dòng
// đó: cron `pg_dump` hằng đêm (với `pg_dump` giả lành/lỗi), cron của root, các khối chạy tay một lần, khối
// kiểm kê và cách nạp passphrase.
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
        /^(set -a; \. \/root\/\.dhcb-cron-env|(IFS= )?read -\w+ .*ENV_BACKUP_PASSPHRASE)/.test(text)
      ) {
        loads++
        if (depth === 0) leaks.push(text)
        // Thiếu `IFS=` thì `read` cắt khoảng trắng hai đầu passphrase mà không báo gì.
        if (text.startsWith('read ')) leaks.push(text)
      }
    }
    expect(loads).toBeGreaterThan(0)
    expect(leaks).toEqual([])
  })
})

/** Khối lệnh bash duy nhất trong tài liệu có chứa `needle`. */
function block(doc: string, needle: string): string {
  const found = [...fs.readFileSync(doc, 'utf8').matchAll(/^ *```bash\n([\s\S]*?)^ *```/gm)].filter(
    (m) => m[1]!.includes(needle),
  )
  expect(found).toHaveLength(1)
  return found[0]![1]!
}

/** Chạy lệnh của tài liệu với `/root`, `/var/…` trỏ vào thư mục tạm và công cụ giả đứng đầu PATH. */
function runDoc(
  command: string,
  tools: Record<string, string>,
  { shell = ['bash'], input = '' }: { shell?: string[]; input?: string } = {},
) {
  const bin = path.join(dir, 'bin')
  for (const d of ['bin', 'root', 'var/www/dhcb', 'var/log', 'var/backups'])
    fs.mkdirSync(path.join(dir, d), { recursive: true })
  for (const [name, body] of Object.entries({ sudo: 'shift 2; exec "$@"', ...tools }))
    fs.writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 })
  const local = command
    .replaceAll(/(?<![\w.])\/(root|var|home|opt|etc|usr\/local)(?=[/ \n])/g, `${dir}/$1`)
    .replaceAll('find / ', `find ${dir} `)
  const run = spawnSync(shell[0]!, [...shell.slice(1), '-c', local], {
    encoding: 'utf8',
    input,
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}`, HOME: dir, LANG: 'C.UTF-8' },
  })
  return { status: run.status, out: run.stdout + run.stderr }
}
const SECRET = `p$HOME "q" \\d %e #f`
function writeCronEnv(): void {
  fs.mkdirSync(path.join(dir, 'root'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'root/.dhcb-cron-env'), `ENV_BACKUP_PASSPHRASE='${SECRET}'\n`)
}
const NPM_ECHO = 'echo "npm $* [$ENV_BACKUP_PASSPHRASE]"'

const ROOT_CRON_DOCS = [
  'docs/setup-postgresql-vps.md',
  'docs/runbook-dung-vps-moi-tu-dau.md',
  'docs/deploy-vps-ubuntu.md',
]
describe.each(ROOT_CRON_DOCS)('cron sao lưu của root trong %s', (doc) => {
  const commands = readLines(doc)
    .filter((line) => /^\d+ 3 \* \* \* .*npm run backup:/.test(line))
    .map((line) => line.replace(/^(\S+ ){5}/, ''))

  // /bin/sh là dash trên Debian/Ubuntu và bash chế độ posix trên Oracle Linux.
  it.each([[['sh']], [['bash', '--posix']]])('chạy bằng %j', (shell) => {
    expect(commands.some((c) => c.includes('backup:r2 -- --require-encryption'))).toBe(true)
    for (const command of commands) {
      const log = path.join(dir, />> (\S+)/.exec(command)![1]!)
      fs.rmSync(path.join(dir, 'root'), { recursive: true, force: true })
      const missing = runDoc(command, { npm: NPM_ECHO }, { shell })
      expect(missing.status, command).not.toBe(0)
      expect(fs.readFileSync(log, 'utf8')).toContain('.dhcb-cron-env') // lỗi nạp file phải vào log
      expect(missing.out).toBe('')

      writeCronEnv()
      expect(runDoc(command, { npm: NPM_ECHO }, { shell })).toEqual({ status: 0, out: '' })
      expect(fs.readFileSync(log, 'utf8')).toContain(`[${SECRET}]`)
    }
  })
})

describe('khối chạy tay một lần: in kết quả của chính lượt đó, thoát đúng mã', () => {
  const pgDumpBlock = () => block('docs/setup-postgresql-vps.md', 'dong=$(sudo -u postgres crontab')
  function runPgDump(crontab: string, pgDump: string) {
    fs.mkdirSync(path.join(dir, 'var/backups'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'var/backups/pg-dump.log'), 'Dump xong: đêm trước\n')
    fs.writeFileSync(path.join(dir, 'tab'), crontab.replaceAll('/var/', `${dir}/var/`))
    return runDoc(pgDumpBlock(), { crontab: `cat '${dir}/tab'`, pg_dump: pgDump })
  }
  const cronLine = () =>
    readLines('docs/setup-postgresql-vps.md').find((l) => /^0 3 .*pg_dump /.test(l))! + '\n'

  it('pg_dump lành, lỗi, và crontab không có dòng pg_dump', () => {
    const ok = runPgDump(`# ghi chú pg_dump\n${cronLine()}`, 'echo "select 1;"')
    expect(ok.status, ok.out).toBe(0)
    expect(ok.out).toMatch(/^Dump xong: \S+dhcb_\d{8}\.sql\.gz\n$/)

    const bad = runPgDump(cronLine(), 'echo "mat ket noi" >&2; exit 1')
    expect(bad.status).toBe(1)
    expect(bad.out).toContain('Dump LỖI: ')
    expect(bad.out).toContain('mat ket noi')
    expect(bad.out).not.toContain('Dump xong')

    const none = runPgDump('0 4 * * 0 bash verify\n', 'exit 0')
    expect(none.status).toBe(1)
    expect(none.out).toContain('LỖI: crontab của postgres không có dòng pg_dump')
  })

  it('backup:r2: lỗi thì mã khác 0 và không lấy dòng ✅ của đêm trước', () => {
    const text = block('docs/deploy-vps-ubuntu.md', 'npm run backup:r2 -- --require-encryption\n)')
    writeCronEnv()
    expect(runDoc(text, { npm: NPM_ECHO })).toEqual({
      status: 0,
      out: `npm run backup:r2 -- --require-encryption [${SECRET}]\n`,
    })
    fs.writeFileSync(path.join(dir, 'var/log/pg-backup-r2.log'), '✅ Hoàn tất\n')
    const bad = runDoc(text, { npm: 'echo "❌ Lỗi"; exit 1' })
    expect(bad).toEqual({ status: 1, out: '❌ Lỗi\n' })
  })

  it('kiểm passphrase đã cất: nhận nguyên chuỗi, gõ sai vẫn dọn tệp tạm và thoát mã khác 0', () => {
    const text = block('docs/deploy-vps-ubuntu.md', 'thu-giai-ma')
    const typed = `  ${SECRET} `
    const ok = runDoc(text, { npm: NPM_ECHO }, { input: `${typed}\n` })
    expect(ok.status, ok.out).toBe(0)
    expect(ok.out).toContain(`[${typed}]`)
    // Sai passphrase: restore:r2 giữ lại bản mã hoá đã tải ở <out>.enc rồi thoát mã 1.
    const bad = runDoc(text, { npm: 'touch "$6.enc"; ls "$6.enc"; exit 1' }, { input: 'sai\n' })
    expect(bad.status).toBe(1)
    expect(bad.out).toContain('/root/thu-giai-ma.')
    expect(fs.readdirSync(path.join(dir, 'root'))).toEqual([])
  })
})

describe('khối kiểm kê máy chủ trước khi merge', () => {
  it('in được lịch, script, dump và app; che giá trị bí mật ở mọi dạng viết', () => {
    const file = (name: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.writeFileSync(path.join(dir, name), text)
    }
    const lines = [
      `5 3 * * * ENV_BACKUP_PASSPHRASE=LO1 npm run backup:r2`,
      `5 3 * * * export ENV_BACKUP_PASSPHRASE='LO2 LO2'; npm run backup:env`,
      `5 3 * * * R2_SECRET_ACCESS_KEY="LO3 \\" LO3" PGPASSWORD=LO3\\ LO3 npm run backup:system`,
      `0 0 * * * curl -H "x-cron-key: LO4 LO4" https://vi-du.test/a`,
      `0 0 * * * curl -H 'Authorization: Bearer LO5' -u ten:LO5 https://vi-du.test/b`,
      `0 1 * * * pg_dump postgres://ten:LO6@LO6@127.0.0.1/db | gzip`,
      `0 2 * * * chay --password LO7 --api-key='LO7 LO7' --token "LO7 LO7"`,
      `0 2 * * * curl -u "ten:LO8 LO8" https://vi-du.test/c`,
      `0 2 * * * env 'DB_PASS=LO9 LO9' chay`,
      `0 2 * * * env "MY_TOKEN=LO9 'LO9" chay`,
      `0 2 * * * X_KEY=$'LO9\\'LO9 LO9' chay`,
      `0 2 * * * X_KEY="chua dong LO9`,
      `0 2 * * * MAT_PASS='LO10'"'"'LO10 LO10' chay`,
    ]
    file('tab', lines.join('\n') + '\n')
    file('etc/cron.d/sao-luu', '# chú thích\n5 3 * * * opc DB_PASSWORD=LO11 /opt/sao-luu.sh\n')
    file('opt/sao-luu.sh', "set -e\nexport ENV_BACKUP_PASSPHRASE='LO12'\nnpm run backup:r2\n")
    file(
      'etc/systemd/system/a.service',
      'Environment="A_TOKEN=LO13 LO13"\nExecStart=pg_dump dhcb\n',
    )
    file('var/backups/dhcb_20261225.sql.gz', 'x')
    file('home/opc/dhcb/ecosystem.config.cjs', '')
    const { out } = runDoc(block('docs/setup-postgresql-vps.md', 'che() {'), {
      crontab: `test "$3" = opc && cat '${dir}/tab' || echo "no crontab for $3" >&2`,
      systemctl: 'echo "sao-luu.timer"',
      ps: 'echo "opc PM2 v6: God Daemon (/home/opc/.pm2)"',
    })
    expect(out).not.toMatch(/LO\d/)
    for (const shown of [
      '== crontab của root\nno crontab for root',
      'ENV_BACKUP_PASSPHRASE=*** npm run backup:r2',
      'ENV_BACKUP_PASSPHRASE=*** npm run backup:env',
      'DB_PASSWORD=*** /opt/sao-luu.sh',
      '1:set -e',
      'sao-luu.timer',
      'dhcb_20261225.sql.gz',
      '/home/opc/dhcb',
      'opc PM2 v6',
      'pg_dump: ',
    ])
      expect(out).toContain(shown)
  })
})
