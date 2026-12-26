// Máy chủ chèn tiêu đề/canonical theo TỪNG trang (apps/server/src/seoPages.ts), nên service worker
// không được lưu HTML của trang khác làm app-shell offline dưới khoá '/'.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

const SW = readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8')
const ORIGIN = 'https://www.donghanhcungban.org'

async function navigate(pathname: string, cachedShell?: string): Promise<string | undefined> {
  const store = new Map<string, string>()
  if (cachedShell) store.set('/', cachedShell)
  const listeners: Record<string, (event: unknown) => void> = {}
  const page = (url: string) => {
    const body = `html:${new URL(url, ORIGIN).pathname}`
    return { ok: true, body, clone: () => ({ ok: true, body }) }
  }
  vm.runInNewContext(SW, {
    URL,
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, fn: (event: unknown) => void) => (listeners[type] = fn),
    },
    caches: {
      match: async (key: string) => store.get(key),
      open: async () => ({
        put: async (key: string, res: { body: string }) => void store.set(key, res.body),
      }),
    },
    fetch: async (req: string | { url: string }) => page(typeof req === 'string' ? req : req.url),
  })
  const pending: Promise<unknown>[] = []
  let response: Promise<unknown> | undefined
  listeners.fetch!({
    request: { method: 'GET', mode: 'navigate', url: ORIGIN + pathname },
    respondWith: (p: Promise<unknown>) => (response = p),
    waitUntil: (p: Promise<unknown>) => pending.push(p),
  })
  await response
  await Promise.all(pending)
  return store.get('/')
}

describe('sw.js — app-shell offline', () => {
  it('mở trang chủ thì làm mới shell', async () => {
    expect(await navigate('/', 'cũ')).toBe('html:/')
  })

  it('mở trang khác không đè shell', async () => {
    expect(await navigate('/goc-hoc-tap/english/tu-dien/apple', 'cũ')).toBe('cũ')
  })

  it('chưa có shell thì tải trang chủ, không lấy trang đang xem', async () => {
    expect(await navigate('/ghi-chu')).toBe('html:/')
  })
})
