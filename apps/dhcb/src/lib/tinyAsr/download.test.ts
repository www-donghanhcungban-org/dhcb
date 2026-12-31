// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { readExact, fetchAssets } from './download'
it('giới hạn byte thật khi tải và giải nén', async () => {
  const stream = () => new Blob([Uint8Array.of(1, 2, 3)]).stream()
  expect(await readExact(stream(), 3)).toEqual(Uint8Array.of(1, 2, 3))
  await expect(readExact(stream(), 2)).rejects.toThrow('SIZE')
  await expect(readExact(stream(), 4)).rejects.toThrow('SIZE')
})
afterEach(() => vi.unstubAllGlobals())
it('không tự tải khi gói đã bị thẻ khác xóa sau lúc xác nhận dùng cache', async () => {
  const fetch = vi.fn(async () => new Response('missing', { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('navigator', {
    locks: { request: (_key: string, fn: () => Promise<unknown>) => fn() },
  })
  vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined }) })
  await expect(fetchAssets('vi', vi.fn(), 0)).rejects.toThrow('CONSENT')
  expect(fetch).not.toHaveBeenCalled()
})
it('loại tệp hỏng khỏi cache, không tự tải lại hoặc dùng WASM hỏng', async () => {
  const remove = vi.fn()
  vi.stubGlobal('navigator', {
    locks: { request: (_key: string, fn: () => Promise<unknown>) => fn() },
  })
  vi.stubGlobal('caches', {
    open: async () => ({ match: async () => new Response(new Uint8Array(885977)), delete: remove }),
  })
  await expect(fetchAssets('en', vi.fn(), 0)).rejects.toThrow('HASH')
  expect(remove).toHaveBeenCalledOnce()
})
