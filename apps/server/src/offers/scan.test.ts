// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { currentOffers, ids, programs, type Program } from '@dhcb/core-contracts/offers'
import { scanDay, startOffers } from './job.js'
import { collect, verify, excerpt, classify, deadlineNear, type Finding } from './scan.js'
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
  it('kiểm hạn ở Việt Nam; ưu đãi còn hạn không bị ẩn chỉ vì lâu chưa kiểm lại', () => {
    const day = '14/12/2026'
    const page = new Map<Program, string>([['cf', text + ' ' + day]])
    expect(verify(page, [result], now)).toEqual([])
    expect(verify(page, [{ ...result, end: '2028-02-03' }], now)).toEqual([])
    const rows = verify(page, [{ ...result, end: day }], now)
    expect(rows).toHaveLength(1)
    expect(currentOffers(rows, Date.parse('2026-12-14T17:00:00Z'))).toEqual([])
    // Không công bố hạn: vẫn giữ qua 72 giờ không kiểm được, chỉ ẩn khi quá 14 ngày.
    const undated = verify(data, [result], now)
    expect(currentOffers(undated, +now + 72 * 3600000)).toEqual(undated)
    expect(currentOffers(undated, +now + 14 * 24 * 3600000)).toEqual([])
    // Có hạn trong tương lai: giữ nguyên tới đúng hạn dù checkedAt đã cũ nhiều ngày.
    const dated = [{ ...undated[0]!, expiresAt: '2027-03-01T16:59:59.999Z' }]
    expect(currentOffers(dated, Date.parse('2027-02-01T00:00:00Z'))).toEqual(dated)
    expect(currentOffers(dated, Date.parse('2027-03-01T17:00:00Z'))).toEqual([])
    // Đồng hồ lệch (checkedAt ở tương lai) vẫn bị loại.
    expect(currentOffers(undated, +now - 1)).toEqual([])
  })
  it('quét hỏng nhiều ngày liền vẫn giữ ưu đãi còn hạn', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const old = new Date(Date.now() - 5 * 24 * 3600000)
    const kept = [
      {
        ...verify(data, [result], old)[0]!,
        expiresAt: new Date(Date.now() + 30 * 24 * 3600000).toISOString(),
      },
    ]
    await publish(dir, kept)
    // Mọi nguồn rớt mạng → không còn gì để xác minh.
    await scanDay(
      'fake',
      dir,
      async () => {
        throw Error('timeout')
      },
      vi.fn(),
    )
    expect(await readOffers(dir)).toEqual(kept)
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
    const health = await import('@dhcb/core-ai/providerHealth')
    const recorded = vi.spyOn(health, 'recordAnthropicOutcome')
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
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 8192 })
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty('fallbacks')
    expect(create.mock.calls[0]?.[1]).toMatchObject({ maxRetries: 0 })
    expect(recorded.mock.calls).toEqual([[{ kind: 'success' }, 'offers']])
  })

  describe('bộ quét tìm được ưu đãi thật (sửa 2026-12-14: quét ra 0 dù nguồn có ưu đãi)', () => {
    const page = (body: string) => '<html><body><main>' + body + '</main></body></html>'

    it('lấy cả những lần xuất hiện sau của từ khoá, không chỉ lần đầu (menu)', () => {
      const filler = 'x '.repeat(900)
      const html = page(
        'Menu credits ' + filler + 'Get started with $10k in credits to build and launch.',
      )
      const out = excerpt('do', html)
      expect(out).toContain('$10k in credits')
      expect(out).toContain('Menu credits')
    })

    it('tối đa 3 cửa sổ không chồng nhau, mỗi cửa sổ ≤ 1200 ký tự', () => {
      const html = page(('credits ' + 'y '.repeat(1000)).repeat(6))
      const out = excerpt('do', html)
      expect(out.split(' … ')).toHaveLength(3)
      for (const w of out.split(' … ')) expect(w.length).toBeLessThanOrEqual(1200)
    })

    it('"no longer available" xa vùng ưu đãi không xoá nguồn; banner đóng đơn ở đầu trang thì có', () => {
      const far = 'z '.repeat(1500)
      const offer = 'Free GitHub Pro while you are a student. '
      expect(excerpt('pack', page(offer + far + 'Old item no longer available.'))).toContain(
        'Free GitHub Pro',
      )
      expect(excerpt('pack', page('Applications are now closed. ' + offer + far))).toBe('')
      // cửa sổ có thông báo đóng bị loại, cửa sổ khác vẫn giữ
      const mixed = page(
        'credits ' + 'w '.repeat(400) + 'no longer available ' + far + ' Get $5k in credits now',
      )
      expect(excerpt('do', mixed)).toContain('$5k in credits')
      expect(excerpt('do', mixed)).not.toContain('no longer available')
    })

    it('ngày ở xa ưu đãi không làm mất ưu đãi; ngày/hạn sát ưu đãi vẫn loại', () => {
      const far = ' lorem'.repeat(80)
      const away = new Map<Program, string>([['cf', text + far + ' 01/01/2030']])
      expect(deadlineNear(away.get('cf')!, result.benefit, result.condition)).toBe(false)
      expect(verify(away, [result], now)).toHaveLength(1)
      const near = new Map<Program, string>([['cf', text + ' valid until further notice']])
      expect(deadlineNear(near.get('cf')!, result.benefit, result.condition)).toBe(true)
      expect(verify(near, [result], now)).toEqual([])
      const before = new Map<Program, string>([['cf', 'Offer ends soon. ' + text]])
      expect(verify(before, [result], now)).toEqual([])
    })

    it('lỗi tải một trang chỉ mất đúng nguồn đó, không kéo theo nguồn cùng tên miền', async () => {
      const origin = new URL(programs.activate.url).origin
      expect(new URL(programs.aws.url).origin).toBe(origin)
      const pages = await collect(async (url, init) => {
        if (String(url) === programs.activate.url) throw Error('timeout')
        return mockSource(url, init)
      })
      expect(pages.has('activate')).toBe(false)
      expect(pages.has('aws')).toBe(true)
    })

    it('thử lại một lần khi tải lỗi thoáng qua', async () => {
      let tries = 0
      const pages = await collect(async (url, init) => {
        if (String(url) === programs.cf.url && tries++ === 0) throw Error('timeout')
        return mockSource(url, init)
      })
      expect(pages.has('cf')).toBe(true)
      expect(tries).toBe(2)
    })

    it('robots.txt đọc lỗi vẫn bỏ cả tên miền (an toàn mặc định)', async () => {
      const calls: string[] = []
      const pages = await collect(async (url) => {
        calls.push(String(url))
        throw Error('down')
      })
      expect(pages.size).toBe(0)
      expect(calls.every((u) => u.endsWith('/robots.txt'))).toBe(true)
    })

    it('nhận trang 2,25 MB (như cloud.google.com) nhưng chặn trang vượt 4 MiB', async () => {
      const big = (bytes: number) => async (url: string | URL | Request, init?: RequestInit) =>
        String(url).endsWith('robots.txt')
          ? mockSource(url, init)
          : new Response(
              '<html><body><main>' +
                programs.cf.signal +
                ' $10k ' +
                ' '.repeat(bytes) +
                '</main></body></html>',
              { headers: { 'Content-Type': 'text/html' } },
            )
      expect((await collect(big(2_250_000))).get('cf')).toContain('$10k')
      expect((await collect(big(4 * 1024 * 1024 + 10))).has('cf')).toBe(false)
      // Test nặng cố ý (16 nguồn × trang vài MB, hai lần): dưới coverage trên CI chạy sát trần 5 giây
      // mặc định của vitest và từng hết giờ (PR #1557) nên đặt trần riêng, không đụng assertion nào.
    }, 30_000)
  })
})
