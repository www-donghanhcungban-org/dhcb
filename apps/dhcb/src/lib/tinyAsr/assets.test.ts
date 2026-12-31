import { expect, it } from 'vitest'
import { assets, pack, urlFor } from './assets'
it('chỉ lấy gói cùng nguồn cho tiếng đã chọn', () => {
  expect(
    pack('vi')
      .map(urlFor)
      .every((url) => url.startsWith('/tinyasr/') && url.endsWith('.bin')),
  ).toBe(true)
  expect(pack('vi')).not.toContain(assets.en)
  expect(pack('en').reduce((n, a) => n + a.size, 0)).toBe(36223773)
  expect(pack('vi').reduce((n, a) => n + a.size, 0)).toBe(39616919)
})
