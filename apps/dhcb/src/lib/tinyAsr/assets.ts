import type { Language } from './contract'
export const revision = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84'
export const assets = {
  wasm: {
    file: 'tinyasr.wasm',
    size: 885977,
    raw: 885977,
    hash: 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
  },
  vad: {
    file: 'silero_vad.onnx.gz',
    size: 1936861,
    raw: 2204103,
    hash: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
  },
  en: {
    file: 'en-ru-uk.tzf.gz',
    size: 33400935,
    raw: 38257705,
    hash: '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53',
  },
  vi: {
    file: 'vi.tzf.gz',
    size: 36794081,
    raw: 41179177,
    hash: '3181dd5e2382c447fb09e204b90dd43f5cf93d44dab32ee20bb2b162cee139bb',
  },
} as const
export type Asset = (typeof assets)[keyof typeof assets]
export const urlFor = (asset: Asset) => '/tinyasr/' + revision + '/' + asset.file + '.bin'
export const pack = (lang: Language) => [assets.wasm, assets.vad, assets[lang]]
export const cacheName = 'dhcb-tinyasr'
export const lockName = 'dhcb-tinyasr-assets'
export async function missing(lang: Language) {
  const cache = await caches.open(cacheName)
  let total = 0
  for (const item of pack(lang)) if (!(await cache.match(urlFor(item)))) total += item.size
  return total
}
export async function erase(lang: Language) {
  return navigator.locks.request(lockName, async () => {
    const cache = await caches.open(cacheName)
    await cache.delete(urlFor(assets[lang]))
    if (!(await cache.match(urlFor(assets[lang === 'vi' ? 'en' : 'vi']))))
      await caches.delete(cacheName)
  })
}
