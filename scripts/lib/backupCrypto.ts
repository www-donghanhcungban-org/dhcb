// Mã hoá/giải mã bản sao PostgreSQL THEO LUỒNG (dump có thể hàng GB, không giữ trong RAM).
//
// Bố cục tệp `.sql.gz.enc` (phiên bản 1):
//   magic 'DHCBENC' (7) | phiên bản (1) | salt scrypt (16) | iv (12) | bản mã | auth tag GCM (16)
// 36 byte đầu nằm trong AAD: sửa bất kỳ byte nào của header cũng làm auth tag sai.
// Tag ở CUỐI vì chỉ biết nó sau khi đã đọc hết dump. Định dạng `.enc` cũ của backup:env và
// backup:system (salt | iv | tag | bản mã, không magic) giữ nguyên, không đọc được bằng mô-đun này.
// Đổi tham số scrypt hay bố cục thì tăng FORMAT_VERSION và vẫn phải đọc được phiên bản 1.

import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const MAGIC = Buffer.from('DHCBENC', 'ascii')
const FORMAT_VERSION = 1
const SALT_LENGTH = 16
const IV_LENGTH = 12
const TAG_LENGTH = 16
const HEADER_LENGTH = MAGIC.length + 1 + SALT_LENGTH + IV_LENGTH
const ALGORITHM = 'aes-256-gcm'
/** Trần của AES-GCM cho một cặp khoá + iv: 2^36 - 32 byte (~64 GB). */
const MAX_PLAINTEXT_BYTES = 2 ** 36 - 32
/** N·r·128 = 32 MiB cho mỗi lần suy khoá; `maxmem` mặc định của Node vừa đúng mức đó nên phải nới. */
const SCRYPT_OPTIONS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }

export const ENCRYPTED_SUFFIX = '.enc'

/** Kích thước tệp sau mã hoá — dùng đặt ContentLength và so với kích thước object trên R2. */
export function encryptedSize(plainSize: number): number {
  return HEADER_LENGTH + plainSize + TAG_LENGTH
}

function deriveKey(passphrase: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passphrase, salt, 32, SCRYPT_OPTIONS, (err, key) =>
      err ? reject(err) : resolve(key),
    )
  })
}

async function* encryptChunks(filePath: string, plainSize: number, passphrase: string) {
  if (!passphrase) throw new Error('Thiếu passphrase mã hoá.')
  if (plainSize > MAX_PLAINTEXT_BYTES) throw new Error('Tệp vượt trần 64 GB của AES-GCM.')
  const salt = crypto.randomBytes(SALT_LENGTH)
  const iv = crypto.randomBytes(IV_LENGTH)
  const header = Buffer.concat([MAGIC, Buffer.from([FORMAT_VERSION]), salt, iv])
  const cipher = crypto.createCipheriv(ALGORITHM, await deriveKey(passphrase, salt), iv, {
    authTagLength: TAG_LENGTH,
  })
  cipher.setAAD(header)
  yield header
  let seen = 0
  for await (const chunk of fs.createReadStream(filePath) as AsyncIterable<Buffer>) {
    seen += chunk.length
    // ContentLength đã khai theo plainSize: tệp đổi giữa chừng thì phải hỏng, không gửi lệch byte.
    if (seen > plainSize) break
    yield cipher.update(chunk)
  }
  if (seen !== plainSize) throw new Error('Bản sao thay đổi kích thước khi đang mã hoá.')
  cipher.final()
  yield cipher.getAuthTag()
}

/** Luồng bản mã của `filePath`; phát ra đúng `encryptedSize(plainSize)` byte hoặc báo lỗi. */
export function createEncryptedStream(
  filePath: string,
  plainSize: number,
  passphrase: string,
): Readable {
  return Readable.from(encryptChunks(filePath, plainSize, passphrase), { objectMode: false })
}

export type BackupFormat = 'encrypted' | 'gzip' | 'unknown'

/** Nhận loại tệp bằng byte đầu tệp, không tin đuôi tên. */
export function detectBackupFormat(filePath: string): BackupFormat {
  const fd = fs.openSync(filePath, 'r')
  try {
    const head = Buffer.alloc(MAGIC.length)
    const read = fs.readSync(fd, head, 0, head.length, 0)
    if (read === MAGIC.length && head.equals(MAGIC)) return 'encrypted'
    return read >= 2 && head[0] === 0x1f && head[1] === 0x8b ? 'gzip' : 'unknown'
  } finally {
    fs.closeSync(fd)
  }
}

/**
 * Giải mã `srcPath` ra tệp MỚI `destPath` quyền 0600. Hàm chỉ trả về bình thường sau khi auth tag
 * đúng; mọi nhánh lỗi đều xoá phần đã ghi. Trong lúc chạy, nội dung ở `destPath` CHƯA được xác
 * thực — người gọi phải chờ hàm xong rồi mới dùng.
 */
export async function decryptBackupFile(
  srcPath: string,
  destPath: string,
  passphrase: string,
): Promise<void> {
  const src = await fs.promises.open(srcPath, 'r')
  try {
    const { size } = await src.stat()
    const header = Buffer.alloc(HEADER_LENGTH)
    const tag = Buffer.alloc(TAG_LENGTH)
    if (size < encryptedSize(0)) throw new Error('Tệp mã hoá bị cụt (ngắn hơn phần đầu và cuối).')
    await src.read(header, 0, HEADER_LENGTH, 0)
    await src.read(tag, 0, TAG_LENGTH, size - TAG_LENGTH)
    if (!header.subarray(0, MAGIC.length).equals(MAGIC))
      throw new Error('Tệp không phải bản sao mã hoá của dự án.')
    const version = header[MAGIC.length]
    if (version !== FORMAT_VERSION)
      throw new Error(`Không đọc được phiên bản định dạng mã hoá ${version}.`)

    const saltEnd = MAGIC.length + 1 + SALT_LENGTH
    const key = await deriveKey(passphrase, header.subarray(MAGIC.length + 1, saltEnd))
    const decipher = crypto.createDecipheriv(ALGORITHM, key, header.subarray(saltEnd), {
      authTagLength: TAG_LENGTH,
    })
    decipher.setAAD(header)
    decipher.setAuthTag(tag)

    const body =
      size === encryptedSize(0)
        ? Readable.from([])
        : src.createReadStream({
            start: HEADER_LENGTH,
            end: size - TAG_LENGTH - 1,
            autoClose: false,
          })
    // 'wx': không ghi đè tệp có sẵn. Mở trước khối try để lỗi EEXIST không dẫn tới xoá tệp đó.
    const dest = await fs.promises.open(destPath, 'wx', 0o600)
    try {
      await pipeline(body, decipher, dest.createWriteStream())
    } catch (err) {
      await fs.promises.rm(destPath, { force: true })
      // Lỗi đĩa (đầy, không đọc được) mang `syscall`; đừng báo nhầm thành sai passphrase.
      if ((err as NodeJS.ErrnoException).syscall) throw err
      throw new Error(
        'Giải mã thất bại: sai ENV_BACKUP_PASSPHRASE (bản cũ cần đúng passphrase lúc nó được tạo), ' +
          'hoặc tệp bị cụt/bị sửa.',
      )
    }
  } finally {
    await src.close()
  }
}
