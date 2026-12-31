import { expect, it } from 'vitest'
import { filenameFromDisposition } from './accountApi'

it('tên dự phòng đổi ngày đúng nửa đêm Việt Nam, kể cả giao thừa', () => {
  const midnight = new Date('2026-12-31T17:00:00Z')
  expect(filenameFromDisposition(null, new Date(midnight.getTime() - 1))).toBe(
    'dhcb-du-lieu-cua-toi-2026-12-31.json',
  )
  expect(filenameFromDisposition(null, midnight)).toBe('dhcb-du-lieu-cua-toi-2027-01-01.json')
  expect(filenameFromDisposition('attachment; filename="account.json"', midnight)).toBe(
    'account.json',
  )
})
