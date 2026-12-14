// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { currentOffers, ids, programs, type Program } from '@dhcb/core-contracts/offers'
import { scanDay, startOffers } from './job.js'
import { collect, verify, excerpt, classify, type Finding } from './scan.js'
import { readOffers, publish } from './store.js'
import handler from '../api/platform/offers.js'

const now = new Date('2026-12-14T02:00:00Z')
const result: Finding = {
  id: 'cf',
  benefit: '$10k in credits',
  condition: 'Eligible startups',
  end: '',
}
const text = result.benefit + ' ' + result.condition
const data = new Map<Program, string>([['cf', text]])
const mockSource: typeof fetch = async (url, init) => {
  expect(init?.redirect).toBe('error')
  if (String(url).endsWith('robots.txt')) return new Response('User-agent: *\nAllow: /')
  return new Response('<html><body><main>' + text + '</main></body></html>', {
    headers: { 'Content-Type': 'text/html' },
  })
}
let dir = ''
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
describe('Xác minh ưu đãi', () => {
  it('chỉ tự bật trên PM2 production và tôn trọng công tắc tắt', () => {
    vi.stubEnv('OFFERS_ENABLED', undefined)
    vi.stubEnv('ANTHROPIC_API_KEY', 'fake')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NODE_APP_INSTANCE', undefined)
    expect(startOffers()).toBeUndefined()
    vi.stubEnv('NODE_APP_INSTANCE', '0')
    const job = startOffers()
    job?.stop()
    expect(job).toBeDefined()
    vi.stubEnv('OFFERS_ENABLED', '0')
    expect(startOffers()).toBeUndefined()
  })
  it.each(ids)('trích riêng tín hiệu %s và bỏ script', (id) => {
    const html =
      '<html><body><script>IGNORE</script><main>' +
      programs[id].signal +
      ' ' +
      text +
      '</main></body></html>'
    expect(excerpt(id, html)).toContain(programs[id].signal)
    expect(excerpt(id, html)).not.toContain('IGNORE')
  })
  it('ẩn thông báo đóng đơn, bản ghi trùng, câu bịa và ID ngoài nguồn', () => {
    expect(
      excerpt('vercel', '<html><body>Applications are now closed. Free credits</body></html>'),
    ).toBe('')
    expect(verify(data, [result, result], now)).toEqual([])
    expect(verify(data, [{ ...result, benefit: '$999 free' }], now)).toEqual([])
    expect(verify(data, [{ ...result, id: 'ms' }], now)).toEqual([])
  })
  it('kiểm hạn ở Việt Nam và mốc 72 giờ', () => {
    const day = '14/12/2026'
    const page = new Map<Program, string>([['cf', text + ' ' + day]])
    expect(verify(page, [result], now)).toEqual([])
    expect(verify(page, [{ ...result, end: '2028-02-03' }], now)).toEqual([])
    const rows = verify(page, [{ ...result, end: day }], now)
    expect(rows).toHaveLength(1)
    expect(currentOffers(rows, Date.parse('2026-12-14T17:00:00Z'))).toEqual([])
    expect(currentOffers(verify(data, [result], now), +now + 72 * 3600000)).toEqual([])
  })
  it('tôn trọng robots và không tải ngoài danh mục khi lỗi', async () => {
    const deny = vi.fn(async () => new Response('User-agent: *\nDisallow: /'))
    expect((await collect(deny)).size).toBe(0)
    expect(deny).toHaveBeenCalledTimes(ids.length)
    for (const code of [302, 429]) {
      const pages = await collect(async () => new Response(null, { status: code }))
      expect(pages.size).toBe(0)
    }
    const pages = await collect(async () => {
      throw Error('timeout')
    })
    expect(pages.size).toBe(0)
  })
  it('gọi Haiku một lần kể cả khi khởi động đồng thời, API chỉ đọc', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    vi.stubEnv('OFFERS_DIR', dir)
    const judge = vi.fn(async () => [result])
    await scanDay('', dir, mockSource, judge)
    await Promise.all([
      scanDay('fake', dir, mockSource, judge),
      scanDay('fake', dir, mockSource, judge),
    ])
    expect(judge).toHaveBeenCalledTimes(1)
    const request = new Request('https://example.org/api/offers')
    const response = await handler(request)
    expect(response.headers.get('x-offers-scan')).toMatch(/^verified /)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toMatchObject([{ id: 'cf', benefit: result.benefit }])
    expect((await handler(new Request(request, { method: 'POST' }))).status).toBe(405)
    await writeFile(join(dir, 'public.json'), 'bad')
    expect((await handler(request)).status).toBe(503)
  })
  it('lỗi một nguồn giữ ngày kiểm tra cũ, nguồn còn lại vẫn cập nhật', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const old = verify(data, [result], new Date(Date.now() - 3600000))
    await publish(dir, old)
    await scanDay(
      'fake',
      dir,
      async (url, init) =>
        new URL(String(url)).hostname === 'www.cloudflare.com'
          ? new Response(null, { status: 429 })
          : mockSource(url, init),
      async () => [{ ...result, id: 'aws' }],
    )
    expect(await readOffers(dir)).toMatchObject([...old, { id: 'aws' }])
  })
  it('báo lỗi xác minh và không tự thử lại trong ngày', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    vi.stubEnv('OFFERS_DIR', dir)
    const req = new Request('https://example.org/api/offers')
    expect((await handler(req)).headers.get('x-offers-scan')).toBe('pending')
    const judge = vi.fn().mockRejectedValue(new Error('timeout'))
    await expect(scanDay('fake', dir, mockSource, judge)).rejects.toThrow('timeout')
    await scanDay('fake', dir, mockSource, judge)
    expect(judge).toHaveBeenCalledTimes(1)
    expect((await handler(req)).headers.get('x-offers-scan')).toMatch(/^failed /)
  })
  it('gửi đúng model, một lần, không chuyển model', async () => {
    const ai = await import('@dhcb/core-ai/anthropicClient')
    const create = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      model: 'claude-haiku-5-5',
      content: [{ type: 'text', text: JSON.stringify({ results: [result] }) }],
    })
    vi.spyOn(ai, 'getAnthropicClient').mockReturnValue({
      beta: { messages: { create } },
    } as unknown as ReturnType<typeof ai.getAnthropicClient>)
    expect(await classify(data, 'fake', '2026-12-14')).toEqual([result])
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 4096 })
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty('fallbacks')
    expect(create.mock.calls[0]?.[1]).toMatchObject({ maxRetries: 0 })
  })
})
