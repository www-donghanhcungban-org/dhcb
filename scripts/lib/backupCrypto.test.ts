// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  createEncryptedStream,
  decryptBackupFile,
  detectBackupFormat,
  encryptedSize,
} from './backupCrypto'

const PASS = 'passphrase thử nghiệm có dấu'
const HEADER = 36
const TAG = 16
let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-crypto-'))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

async function collect(plain: Buffer, declared = plain.length, pass = PASS): Promise<Buffer> {
  const file = path.join(dir, 'nguon')
  fs.writeFileSync(file, plain)
  const chunks: Buffer[] = []
  for await (const chunk of createEncryptedStream(file, declared, pass)) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function decrypt(blob: Buffer, pass = PASS): Promise<Buffer> {
  const src = path.join(dir, 'ma-hoa')
  const dest = path.join(dir, 'giai-ma')
  fs.writeFileSync(src, blob)
  await decryptBackupFile(src, dest, pass)
  return fs.readFileSync(dest)
}

async function expectRejected(blob: Buffer, message: RegExp, pass = PASS): Promise<void> {
  await expect(decrypt(blob, pass)).rejects.toThrow(message)
  expect(fs.readdirSync(dir)).not.toContain('giai-ma') // không để lại bản rõ dở dang
}

describe('mã hoá theo luồng — tròn vòng', () => {
  const CHUNK = 64 * 1024 // khối đọc mặc định của fs.createReadStream
  it.each([0, 1, 15, 16, 17, CHUNK - 1, CHUNK, CHUNK + 1, 3 * CHUNK, 40 * 1024 * 1024 + 7])(
    '%i byte: giải mã đúng, kích thước đúng như tính trước',
    async (size) => {
      const plain = crypto.randomBytes(size)
      const blob = await collect(plain)
      expect(blob.length).toBe(encryptedSize(size))
      expect((await decrypt(blob)).equals(plain)).toBe(true)
    },
    30_000,
  )

  it('hai lần mã hoá cùng nội dung dùng salt và iv khác nhau', async () => {
    const plain = Buffer.from('giống nhau')
    const [a, b] = [await collect(plain), await collect(plain)]
    expect(a.subarray(8, 24).equals(b.subarray(8, 24))).toBe(false)
    expect(a.subarray(24, HEADER).equals(b.subarray(24, HEADER))).toBe(false)
    expect(a.subarray(HEADER).equals(b.subarray(HEADER))).toBe(false)
  })

  it('bản giải mã chỉ chủ sở hữu đọc được, kể cả umask 0', async () => {
    const old = process.umask(0)
    try {
      await decrypt(await collect(Buffer.from('x')))
    } finally {
      process.umask(old)
    }
    expect(fs.statSync(path.join(dir, 'giai-ma')).mode & 0o777).toBe(0o600)
  })

  it('tệp dài hơn hoặc ngắn hơn kích thước đã khai → luồng báo lỗi', async () => {
    await expect(collect(Buffer.alloc(100), 99)).rejects.toThrow(/thay đổi kích thước/)
    await expect(collect(Buffer.alloc(100), 101)).rejects.toThrow(/thay đổi kích thước/)
  })

  it('passphrase rỗng → từ chối mã hoá', async () => {
    await expect(collect(Buffer.from('x'), 1, '')).rejects.toThrow(/Thiếu passphrase/)
  })
})

describe('giải mã — từ chối mọi bản không xác thực được', () => {
  const plain = Buffer.alloc(200_000, 'du lieu ')

  it('sai passphrase', async () => {
    await expectRejected(await collect(plain), /sai ENV_BACKUP_PASSPHRASE/, 'khac')
  })

  it.each([
    ['magic', 0, /không phải bản sao mã hoá/],
    ['phiên bản', 7, /phiên bản định dạng mã hoá/],
    ['salt', 8, /Giải mã thất bại/],
    ['iv', 24, /Giải mã thất bại/],
    ['đầu thân', HEADER, /Giải mã thất bại/],
    ['giữa thân', HEADER + 100_000, /Giải mã thất bại/],
    ['cuối thân', HEADER + 199_999, /Giải mã thất bại/],
    ['đầu tag', HEADER + 200_000, /Giải mã thất bại/],
    ['cuối tag', HEADER + 200_000 + TAG - 1, /Giải mã thất bại/],
  ])('lật một bit ở %s', async (_vung, offset, message) => {
    const blob = await collect(plain)
    blob[offset]! ^= 1
    await expectRejected(blob, message)
  })

  it('header nằm trong AAD: tag tính không kèm header thì không được nhận', async () => {
    const blob = await collect(plain)
    const key = crypto.scryptSync(PASS, blob.subarray(8, 24), 32, {
      N: 2 ** 15,
      r: 8,
      p: 3,
      maxmem: 2 ** 26,
    })
    const cipher = crypto.createCipheriv('aes-256-gcm', key, blob.subarray(24, HEADER))
    const body = Buffer.concat([cipher.update(plain), cipher.final()])
    expect(body.equals(blob.subarray(HEADER, -TAG))).toBe(true) // cùng khoá, cùng bản mã
    await expectRejected(
      Buffer.concat([blob.subarray(0, HEADER), body, cipher.getAuthTag()]),
      /Giải mã thất bại/,
    )
  })

  it.each([1, TAG, 100_000, 200_000])('cụt %i byte cuối', async (cut) => {
    await expectRejected((await collect(plain)).subarray(0, -cut), /Giải mã thất bại/)
  })
  it.each([0, 7, HEADER, HEADER + TAG - 1])('chỉ còn %i byte đầu', async (keep) => {
    await expectRejected((await collect(plain)).subarray(0, keep), /bị cụt/)
  })
  it('thừa byte ở cuối', async () => {
    await expectRejected(
      Buffer.concat([await collect(plain), Buffer.from([0])]),
      /Giải mã thất bại/,
    )
  })

  it('tệp đích đã có → báo lỗi và KHÔNG đụng tới tệp đó', async () => {
    const dest = path.join(dir, 'giai-ma')
    fs.writeFileSync(dest, 'của người dùng')
    await expect(decrypt(await collect(plain))).rejects.toThrow(/EEXIST/)
    expect(fs.readFileSync(dest, 'utf8')).toBe('của người dùng')
  })
})

describe('detectBackupFormat — nhận bằng nội dung', () => {
  it.each([
    ['encrypted', Buffer.from('DHCBENC\x01...')],
    ['gzip', Buffer.from([0x1f, 0x8b, 8, 0])],
    ['unknown', Buffer.from('-- PostgreSQL database dump')],
    ['unknown', Buffer.from('DHCB')],
    ['unknown', Buffer.alloc(0)],
  ])('%s', (format, content) => {
    const file = path.join(dir, 'ten-bat-ky')
    fs.writeFileSync(file, content)
    expect(detectBackupFormat(file)).toBe(format)
  })
})
