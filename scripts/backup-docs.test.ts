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

it('mọi mẫu pg_dump đổi tên bằng `mv -f`: chạy tay mà đích chỉ đọc thì `mv` trần dừng lại hỏi', () => {
  const docs = [...new Set([...CRON_DOCS, ...PASSPHRASE_DOCS])]
  const moves = docs.flatMap(readLines).filter((line) => /\bmv .*\.part"/.test(line))
  expect(moves).toHaveLength(5)
  expect(moves.filter((line) => !line.includes('mv -f "$f.part" "$f"'))).toEqual([])
})

it('lịch root lúc chuyển đổi chạy sau lượt dump 03:05, và upload 0 không được coi là đạt', () => {
  const text = fs.readFileSync('docs/setup-postgresql-vps.md', 'utf8')
  const step = text.slice(
    text.indexOf('\n7. Đặt lịch `backup:r2`'),
    text.indexOf('\n8. Sau khi bước 7'),
  )
  expect(step.match(/^ *\d+ 3 \* \* \* .*backup:r2.*$/gm)).toEqual([
    expect.stringMatching(/^ *35 3 .*--require-encryption/),
  ])
  expect(step).toMatch(/`upload 0` là \*\*chưa đạt\*\*/)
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
    .map((line) => line.trim())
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
  // Khối chỉ được in mảnh trong danh sách biết trước, nên bí mật viết kiểu gì cũng không được hiện ra.
  const CRON = '7 1 * * * '
  const TEN = 'ten:LO1' // ghép lúc chạy để bộ quét bí mật không nhầm chuỗi giả là thật
  const secretLines = [
    'ENV_BACKUP_PASSPHRASE = LO1',
    'ENV_BACKUP_PASSPHRASE= LO1',
    'ENV_BACKUP_PASSPHRASE =LO1',
    'ENV_BACKUP_PASSPHRASE = "LO1 LO1"',
    `FEATURE_STATUS_CRON_KEY = 'LO1'`,
    '"ENV_BACKUP_PASSPHRASE"="LO1"',
    'MAT_KHAU=LO1',
    'KHOÁ_BÍ_MẬT = LO1',
    'DB_PW=LO1',
    '  "passphrase": "LO1",',
    'password: LO1',
    'export A=1 R2_SECRET_ACCESS_KEY=LO1 B=2',
    'A_KEY+=LO1',
    '#ENV_BACKUP_PASSPHRASE=LO1 npm run backup:env',
    `# ${CRON}curl -u ${TEN} https://a.b`,
    'Environment=ENV_BACKUP_PASSPHRASE=LO1',
    'X_KEY="chưa đóng LO1',
    'User=LO1',
    'User = LO1 opc',
    'EnvironmentFile=/etc/LO1.env',
    '. /root/.LO1',
    'source LO1 LO1',
    'export LO1',
    'ENV_BACKUP_PASSPHRASE=LO1;export ENV_BACKUP_PASSPHRASE',
    'LO1 dòng kế của chuỗi nhiều dòng"',
    '12345 6 7 8 9 LO1',
    ...[
      `A_KEY='LO1 LO1~' chay`,
      `A_KEY="LO1 \\" LO1" chay`,
      `A_KEY=$'LO1\\'LO1 LO1' chay`,
      `A_PASS='LO1'"'"'LO1 LO1' chay`,
      `A_KEY=LO1\\ LO1 B_KEY=LO1=LO1== chay`,
      `A_KEY="/var/LO1.sh" pg_dump dhcb`,
      `A_PASS=$(printf %s 'LO1') chay`,
      `A_PASS=\`echo LO1\` chay`,
      `echo LO1 | gpg --batch --passphrase-fd 0 -c x`,
      `gpg --passphrase LO1 -c /var/backups/x`,
      `cat <<< LO1`,
      `bash -c "A_KEY='LO1 LO1' chay"`,
      `curl -s -X POST -H "x-cron-key: LO1 LO1" https://a.b/c`,
      `curl -s -H x-cron-key:LO1 https://a.b/c`,
      `curl -H 'Authorization: Bearer LO1' https://a.b/c`,
      `curl -u ${TEN} https://a.b`,
      `curl -su ${TEN} https://a.b`,
      `curl -sSfu "${TEN} LO1" https://a.b`,
      `curl -d '{"token":"LO1"}' https://a.b`,
      `curl "https://a.b/c?key=LO1&x=1"`,
      `curl https://a.b/var/log/x.log?key=LO1`,
      `curl https://api.telegram.org/bot12:LO1/sendMessage`,
      `curl https://hooks.slack.com/services/T/B/LO1`,
      `wget https://ten:LO1@a.b/opt/x.sh`,
      `pg_dump postgresql://u:LO1@h/db`,
      `pg_dump "postgresql://u:LO1@LO1@h/db?sslmode=x"`,
      `pg_dump "host=h password=LO1"`,
      `mysqldump -pLO1 db`,
      `redis-cli -a LO1 bgsave`,
      `sshpass -p LO1 scp a b`,
      `openssl enc -aes-256-cbc -k LO1 -in a`,
      `openssl enc -pass pass:LO1 -in a`,
      `rclone copy /var/backups r2:x --s3-secret-access-key LO1`,
      `/opt/gui.sh LO1 --ma LO1`,
      `/opt/gui.sh?LO1 /opt/LO1@x.sh`,
      `cd LO1 && cd /opt/a:LO1`,
    ].map((command) => CRON + command),
  ]

  function inventory(crontab: string, awk: string, files: Record<string, string> = {}): string {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.writeFileSync(path.join(dir, name), text)
    }
    fs.writeFileSync(path.join(dir, 'tab'), crontab)
    return runDoc(block('docs/setup-postgresql-vps.md', 'trich() {'), {
      crontab: `test "$3" = opc && cat '${dir}/tab' || echo "no crontab for $3" >&2`,
      systemctl: 'echo "sao-luu.timer"',
      ps: 'echo "opc PM2 v6: God Daemon (LO1)"',
      ...(awk === 'awk' ? {} : { awk: `exec ${awk} "$@"` }),
    }).out.replaceAll(dir, '')
  }
  const awks = ['awk', 'gawk', 'mawk'].filter(
    (name) => spawnSync(name, ['BEGIN { exit 0 }']).status === 0,
  )

  it.each(awks)('%s: không in bí mật viết theo bất kỳ dạng nào, vẫn hiện lịch', (awk) => {
    const text = secretLines.join('\n') + '\n'
    const out = inventory(text, awk, { 'opt/sao-luu.sh': `pg_dump\n${text}` })
    expect(out).not.toContain('LO1')
    expect(out).toContain('-- /opt/sao-luu.sh\n  dòng 1: pg_dump\n')
    const scheduled = secretLines.filter((line) => line.startsWith(CRON)).length
    expect(scheduled).toBeGreaterThan(30)
    expect(out.match(/dòng \d+: 7 1 \* \* \*/g)).toHaveLength(2 * scheduled)
  })

  it.each(awks)('%s: hiện đủ lịch, lệnh, đường dẫn và dấu hiệu', (awk) => {
    const tab = [
      '# 9 9 * * * pg_dump cu',
      'ENV_BACKUP_PASSPHRASE = LO1',
      '5 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:r2 -- --require-encryption; } >> /var/log/r2.log 2>&1',
      '*/10 3-5 1,15 * mon-fri cd /srv/app && npm run backup:r2 && npm run backup:env',
      "@daily bash -c '/root/backup-all.sh' >>/var/log/tat-ca.log",
      '0 0 * * * curl https://a.b',
    ]
    const out = inventory(tab.join('\n') + '\n', awk, {
      'etc/cron.d/sao-luu': '5 3 * * * opc DB_PASSWORD=LO1 /opt/sao-luu.sh\n',
      'opt/sao-luu.sh':
        'set -euo pipefail\npg_dump dhcb | gzip > x\nnode backup-pg-to-r2.ts\npm2 save\n',
      'opt/hai.sh':
        'source /etc/x\nexport ENV_BACKUP_PASSPHRASE=LO1\nexport PATH\nset -o allexport\nnpm run backup:r2\n',
      'etc/systemd/system/a.service':
        '[Service]\nUser=opc\nEnvironmentFile=/etc/LO1\nExecStart=npm run backup:r2\n',
      'etc/systemd/system/b.service': 'User=LO1\nExecStart=pg_dump LO1\n',
      'var/backups/dhcb_20261225.sql.gz': 'x',
      'home/opc/dhcb/ecosystem.config.cjs': '',
    })
    expect(out).not.toContain('LO1')
    for (const shown of [
      '== crontab của root\n  có gán biến ENV_BACKUP_PASSPHRASE ở đây: không\n',
      '== crontab của opc\n' +
        '  dòng 3: 5 3 * * * backup:r2 .dhcb-cron-env --require-encryption [set -a] [nạp tệp] cd:/var/www/dhcb /var/log/r2.log\n' +
        '  dòng 4: */10 3-5 1,15 * mon-fri backup:r2 backup:env [nối && sau backup] cd:/srv/app\n' +
        '  dòng 5: @daily /root/backup-all.sh /var/log/tat-ca.log\n' +
        '  dòng 6: 0 0 * * * (lệnh khác)\n' +
        '  có gán biến ENV_BACKUP_PASSPHRASE ở đây: có\n',
      '-- /etc/cron.d/sao-luu\n  dòng 1: 5 3 * * * user=opc /opt/sao-luu.sh\n',
      '-- /opt/sao-luu.sh\n  dòng 1: [set -e]\n  dòng 2: pg_dump\n  dòng 3: backup-pg-to-r2\n  dòng 4: pm2-save\n',
      '-- /opt/hai.sh\n  dòng 1: [nạp tệp]\n  dòng 2: [export ENV_BACKUP_PASSPHRASE]\n  dòng 3: [export]\n' +
        '  dòng 4: [set -a]\n  dòng 5: backup:r2\n',
      'a.service\n  dòng 2: user=opc\n  dòng 3: [nạp tệp]\n  dòng 4: backup:r2\n',
      'b.service\n  dòng 1: user=(khác)\n  dòng 2: pg_dump\n',
      'sao-luu.timer',
      '/var/backups/dhcb_20261225.sql.gz',
      '/home/opc/dhcb\n',
      'PM2 chạy bằng opc\n',
    ])
      expect(out).toContain(shown)
    expect(out).toMatch(/^npm: (\/\S+|KHÔNG CÓ)$/m)
  })

  it('tìm dump và app bỏ qua ổ mạng', () => {
    const text = block('docs/setup-postgresql-vps.md', 'trich() {')
    const search = text.slice(text.indexOf('  tim() {'), text.indexOf('  echo "== Giờ máy'))
    for (const type of ['nfs', 'nfs4', 'cifs', 'fuse.rclone', 'fuse.s3fs', 'fuse.sshfs'])
      expect(search).toContain(`-fstype ${type} `)
    expect(text.match(/\bfind \//g)).toHaveLength(1) // mọi lượt tìm đều đi qua hàm này

    // Không gắn được ổ mạng thật: coi chính loại hệ tệp của thư mục thử là "nfs" để chứng minh có bỏ qua.
    fs.mkdirSync(path.join(dir, 'var'))
    fs.writeFileSync(path.join(dir, 'var/a.dump'), '')
    const type = spawnSync('find', [dir, '-maxdepth', '0', '-printf', '%F'], { encoding: 'utf8' })
    const run = (source: string) => runDoc(`${source}  tim -name '*.dump' -print\n`, {}).out
    expect(run(search)).toBe(`${dir}/var/a.dump\n`)
    expect(run(search.replace('-fstype nfs ', `-fstype ${type.stdout} `))).toBe('')
  })
})
