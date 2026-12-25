// @vitest-environment node
// Phần đọc danh sách bản sao trên R2 (S3 giả). Phần khoá và trạng thái: opsAlerts.integration.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.fn()
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(function () {
    return { send }
  }),
  ListObjectsV2Command: vi.fn(function (input: unknown) {
    return input
  }),
}))

import { newestBackupOnR2 } from './opsAlerts.js'

const day = (d: number) => new Date(Date.UTC(2026, 11, d))
const object = (Key: string, d: number, Size = 10) => ({ Key, LastModified: day(d), Size })

describe('newestBackupOnR2', () => {
  beforeEach(() => {
    send.mockReset()
    for (const name of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'])
      vi.stubEnv(name, 'gia')
    vi.stubEnv('R2_BACKUP_BUCKET', 'bucket-sao-luu')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('lấy bản mới nhất qua mọi trang, nhận cả bản mã hoá, bỏ tệp lạ và tệp rỗng', async () => {
    send
      .mockResolvedValueOnce({
        Contents: [object('pg-backups/a.sql.gz', 20), object('pg-backups/doc.txt', 25)],
        IsTruncated: true,
        NextContinuationToken: 't2',
      })
      .mockResolvedValueOnce({
        Contents: [object('pg-backups/b.sql.gz.enc', 22), object('pg-backups/c.sql.gz', 24, 0)],
      })
    expect(await newestBackupOnR2()).toEqual({ kind: 'listed', newest: day(22) })
    expect(send.mock.calls[1]?.[0]).toMatchObject({
      Bucket: 'bucket-sao-luu',
      Prefix: 'pg-backups/',
      ContinuationToken: 't2',
    })
  })

  it('bucket rỗng khác với không đọc được', async () => {
    send.mockResolvedValueOnce({})
    expect(await newestBackupOnR2()).toEqual({ kind: 'listed', newest: null })
  })

  it('không đọc hết được danh sách thì không kết luận', async () => {
    send.mockResolvedValue({ Contents: [], IsTruncated: true, NextContinuationToken: 'x' })
    expect(await newestBackupOnR2()).toEqual({ kind: 'error' })
  })

  it.each(['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BACKUP_BUCKET'])(
    'thiếu %s → missing_config, không gọi R2',
    async (name) => {
      vi.stubEnv(name, '')
      expect(await newestBackupOnR2()).toEqual({ kind: 'missing_config' })
      expect(send).not.toHaveBeenCalled()
    },
  )

  it('R2 từ chối: nhật ký chỉ có tên lỗi, không có thông điệp thô', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = new Error('bucket-sao-luu bị từ chối')
    err.name = 'AccessDenied'
    send.mockRejectedValueOnce(err)
    expect(await newestBackupOnR2()).toEqual({ kind: 'error' })
    expect(log.mock.calls.flat().join(' ')).toContain('AccessDenied')
    expect(log.mock.calls.flat().join(' ')).not.toContain('bucket-sao-luu')
    log.mockRestore()
  })
})
