// scripts/retire-backup.test.ts — phần THUẦN của sao lưu tự động trước khi dọn bốn môn (không cần
// pg_dump). Đường chạy thật (pg_dump + pg_restore) đã thử trên PostgreSQL 16 cô lập, xem changelog 0762.
import { describe, expect, it } from 'vitest'
import { BACKUP_TABLES, listingHasAllTables, pgEnvFromUrl } from './lib/retireBackup.ts'

describe('pgEnvFromUrl', () => {
  it('tách URL thành biến PG*, giải mã ký tự đặc biệt, không để mật khẩu trong argv', () => {
    expect(pgEnvFromUrl('postgresql://app:p%40ss%2Fw@db.local:6432/dhcb?sslmode=require')).toEqual({
      PGDATABASE: 'dhcb',
      PGHOST: 'db.local',
      PGPORT: '6432',
      PGUSER: 'app',
      PGPASSWORD: 'p@ss/w',
      PGSSLMODE: 'require',
    })
  })
  it('bỏ trường vắng mặt và từ chối URL không phải postgres', () => {
    expect(pgEnvFromUrl('postgres://localhost/dhcb')).toEqual({
      PGDATABASE: 'dhcb',
      PGHOST: 'localhost',
    })
    expect(() => pgEnvFromUrl('mysql://x/y')).toThrow()
  })
})

describe('listingHasAllTables', () => {
  const line = (s: string, t: string) => `4; 0 1 TABLE DATA ${s} ${t} postgres`
  const full = BACKUP_TABLES.map((x) => line(...(x.split('.') as [string, string]))).join('\n')
  it('đạt khi đủ sáu bảng', () => {
    expect(listingHasAllTables(full)).toBe(true)
  })
  it('KHÔNG đạt khi thiếu một bảng hoặc sai schema', () => {
    expect(listingHasAllTables(full.replace('completion_state', 'x'))).toBe(false)
    expect(listingHasAllTables(full.replace('TABLE DATA english', 'TABLE DATA public'))).toBe(false)
    expect(listingHasAllTables('')).toBe(false)
  })
})
