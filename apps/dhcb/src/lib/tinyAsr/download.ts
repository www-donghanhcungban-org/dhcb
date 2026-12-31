import { cacheName, lockName, pack, urlFor, type Asset } from './assets'
import type { Language } from './contract'

export async function readExact(
  stream: ReadableStream<Uint8Array>,
  size: number,
  progress?: (n: number) => void,
) {
  const reader = stream.getReader()
  const bytes = new Uint8Array(size)
  let offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.byteLength > size) throw Error('SIZE')
      bytes.set(value, offset)
      offset += value.byteLength
      progress?.(value.byteLength)
    }
    if (offset !== size) throw Error('SIZE')
    return bytes
  } finally {
    await reader.cancel()
  }
}
async function load(
  cache: Cache,
  item: Asset,
  progress: (n: number) => void,
  budget: { remaining: number },
) {
  const url = urlFor(item)
  const cached = await cache.match(url)
  if (!cached) {
    if (item.size > budget.remaining) throw Error('CONSENT')
    budget.remaining -= item.size
  }
  const response =
    cached ??
    (await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      mode: 'same-origin',
    }))
  try {
    if (response.status !== 200 || !response.body) throw Error('DOWNLOAD')
    const data = await readExact(response.body, item.size, cached ? undefined : progress)
    const digest = await crypto.subtle.digest('SHA-256', data)
    const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
    if (hash !== item.hash) throw Error('HASH')
    const raw =
      item.size === item.raw
        ? data
        : await readExact(
            new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')),
            item.raw,
          )
    if (!cached) await cache.put(url, new Response(data))
    return raw
  } catch (error) {
    if (cached) await cache.delete(url)
    throw error
  }
}

export async function fetchAssets(
  lang: Language,
  progress: (n: number) => void,
  allowedBytes: number,
) {
  return navigator.locks.request(lockName, async () => {
    const budget = { remaining: allowedBytes }
    const cache = await caches.open(cacheName)
    const [wasm, vad, model] = pack(lang)
    if (!wasm || !vad || !model) throw Error('MANIFEST')
    return {
      wasm: await load(cache, wasm, progress, budget),
      vad: await load(cache, vad, progress, budget),
      model: await load(cache, model, progress, budget),
    }
  })
}
