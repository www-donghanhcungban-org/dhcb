import { afterEach, expect, it, vi } from 'vitest'
import { markSessionChanged } from '@core/sessionEpoch'
import { track } from './analytics'
import { configureQuality, measureProgressDownload, qualityFull, readQuality } from './localQuality'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
})

it('bỏ sự kiện tiếp thị, không gửi và không lưu cả đường dẫn', () => {
  const send = vi.fn()
  vi.stubGlobal('fetch', send)
  track('share_click', { path: '/secret', refCode: 'private', utmSource: 'private' })
  expect(send).not.toHaveBeenCalled()
  expect(localStorage.length).toBe(0)
})

it('cộng theo ngày và thời gian, không tự xóa sau một năm, tách tài khoản', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  const finish = measureProgressDownload('alice')
  vi.advanceTimersByTime(500)
  await finish?.('success')
  await measureProgressDownload('alice')?.('empty')
  vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))
  const fail = measureProgressDownload('alice')
  vi.advanceTimersByTime(2000)
  await fail?.('error')
  const rows = readQuality('alice')?.rows
  expect(rows).toMatchObject([
    { day: '2026-01-01', success: 1, empty: 1, under500ms: 1, under2s: 1 },
    { day: '2027-01-01', error: 1, from2s: 1 },
  ])
  expect(JSON.stringify(rows)).not.toContain('alice')
  expect(readQuality('bob')?.rows).toEqual([])
  expect(measureProgressDownload('')).toBeUndefined()
  expect(measureProgressDownload('guest_test')).toBeUndefined()
})

it('tắt, đổi phiên hoặc xóa trong khi tải không làm số liệu xuất hiện lại', async () => {
  const start = () => measureProgressDownload('alice')
  await start()?.('success')
  const pending = start()
  await configureQuality('alice', 'disable')
  expect(start()).toBeUndefined()
  await configureQuality('alice', 'enable')
  await pending?.('error')
  expect(readQuality('alice')?.rows[0]).toMatchObject({ success: 1, error: 0 })
  const late = start()
  await configureQuality('alice', 'clear')
  await late?.('success')
  const stale = start()
  markSessionChanged()
  await stale?.('success')
  expect(readQuality('alice')?.rows).toEqual([])
})

it('hết dung lượng giữ số liệu cũ, dừng ghi và cho phép xóa để phục hồi', async () => {
  await measureProgressDownload('full')?.('empty')
  const old = readQuality('full')
  vi.stubGlobal('localStorage', {
    getItem: localStorage.getItem.bind(localStorage),
    setItem() {
      throw Error('quota')
    },
  })
  await measureProgressDownload('full')?.('error')
  expect(qualityFull('full')).toBe(true)
  expect(measureProgressDownload('full')).toBeUndefined()
  expect(readQuality('full')).toEqual(old)
  vi.unstubAllGlobals()
  expect(await configureQuality('full', 'clear')).toBe(true)
  expect(qualityFull('full')).toBe(false)
})

it('không ghi lại trường giọng đọc lẫn trong bản ghi theo ngày', async () => {
  await measureProgressDownload('alice')?.('success')
  const journal = readQuality('alice')!
  const key = 'dhcb_quality_v1_alice'
  localStorage.setItem(
    key,
    JSON.stringify({ ...journal, rows: [{ ...journal.rows[0], byGender: 'private' }] }),
  )
  const before = localStorage.getItem(key)
  expect(readQuality('alice')).toBeNull()
  expect(measureProgressDownload('alice')).toBeUndefined()
  expect(localStorage.getItem(key)).toBe(before)
})

it('không xuất dữ liệu ngoài danh sách trường hoặc ghi khi bộ nhớ bị chặn', () => {
  localStorage.setItem(
    'dhcb_quality_v1_alice',
    JSON.stringify({ enabled: true, revision: 1, rows: [], text: 'private' }),
  )
  expect(readQuality('alice')).toBeNull()
  vi.stubGlobal('localStorage', {
    getItem() {
      throw Error('blocked')
    },
  })
  expect(measureProgressDownload('bob')).toBeUndefined()
})
