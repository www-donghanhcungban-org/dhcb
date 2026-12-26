// @vitest-environment node
// Chạy scripts/pm2-reload.sh THẬT với `pm2` và `curl` giả trên PATH. PM2 chép nguyên môi trường của
// shell gọi nó vào app và vào ~/.pm2/dump.pm2, nên passphrase sao lưu không được đi tới lệnh pm2 nào.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm2-reload-'))
  fs.writeFileSync(
    path.join(dir, 'pm2'),
    '#!/usr/bin/env bash\n' +
      'echo "$1 pass=${ENV_BACKUP_PASSPHRASE-khong-co} khac=${BIEN_KHAC-khong-co}" >> "$FAKE_PM2_LOG"\n' +
      'if [ "$1" = jlist ]; then printf "%s" "$FAKE_PM2_JLIST"; fi\n',
    { mode: 0o755 },
  )
  fs.writeFileSync(path.join(dir, 'curl'), '#!/usr/bin/env bash\nexit 0\n', { mode: 0o755 })
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('pm2-reload.sh không trao passphrase sao lưu cho PM2', () => {
  const running = (mode: string) => JSON.stringify([{ name: 'dhcb', pm2_env: { exec_mode: mode } }])

  it.each([
    ['app chưa chạy', '[]', ['jlist', 'start', 'save']],
    ['đổi exec_mode', running('fork_mode'), ['jlist', 'delete', 'start', 'save']],
    ['reload thường', running('cluster_mode'), ['jlist', 'reload', 'save']],
  ])('%s', (_label, jlist, commands) => {
    const log = path.join(dir, 'pm2.log')
    const run = spawnSync('bash', ['scripts/pm2-reload.sh'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dir}${path.delimiter}${process.env.PATH ?? ''}`,
        FAKE_PM2_LOG: log,
        FAKE_PM2_JLIST: jlist,
        ENV_BACKUP_PASSPHRASE: 'passphrase-thu-nghiem',
        BIEN_KHAC: 'giu-nguyen',
      },
    })
    expect(run.status, run.stderr).toBe(0)
    expect(fs.readFileSync(log, 'utf8').trim().split('\n')).toEqual(
      commands.map((name) => `${name} pass=khong-co khac=giu-nguyen`),
    )
  })
})
