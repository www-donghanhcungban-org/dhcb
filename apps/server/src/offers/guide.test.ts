// @vitest-environment node
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { guideSchema, type Guide, type Offer, type Program } from '@dhcb/core-contracts/offers'
import * as ai from '@dhcb/core-ai/anthropicClient'
import * as health from '@dhcb/core-ai/providerHealth'
import handler from '../api/platform/offers.js'
import {
  buildGuides,
  fresh,
  gather,
  guideRoute,
  hashSource,
  relatedLinks,
  fit,
  scrub,
  ungrounded,
  writeGuide,
  young,
} from './guide.js'
import { lean, maxParseChars, readableText } from './scan.js'
import { guideDay, guideRetries, guideUntilDone } from './job.js'
import {
  claimGuides,
  guideWindowMs,
  publish,
  publishGuides,
  readGuides,
  releaseGuides,
} from './store.js'

const now = new Date('2026-12-14T02:00:00Z')
const offer = (id: Program): Offer => ({
  id,
  benefit: 'Up to $250,000 in credits',
  condition: 'Eligible startups',
  checkedAt: now.toISOString(),
  expiresAt: null,
})
const content = {
  summary: 'Chương trình tặng tín dụng đám mây cho startup đủ điều kiện.',
  eligibility: ['Startup đã đăng ký và có website hoạt động'],
  steps: [
    { title: 'Mở trang chính thức', detail: 'Chọn nút đăng ký dành cho startup.' },
    { title: 'Điền hồ sơ', detail: 'Cung cấp thông tin công ty và website.' },
  ],
  documents: [],
  cautions: ['Đối chiếu lại điều kiện trên trang chính thức trước khi nộp.'],
  notStated: ['Trang chính thức chưa nêu rõ thời gian duyệt hồ sơ.'],
}
const guideOf = (id: Program, at: Date, basis = '0123456789abcdef'): Guide => ({
  id,
  ...content,
  generatedAt: at.toISOString(),
  basis,
})
const site = (pages: Record<string, string>, robots = 'User-agent: *\nAllow: /'): typeof fetch =>
  vi.fn(async (url: string | URL | Request) => {
    const href = String(url)
    if (href.endsWith('/robots.txt')) return new Response(robots)
    const body = pages[href]
    if (body === undefined) return new Response('nope', { status: 500 })
    return new Response('<html><body><main>' + body + '</main></body></html>', {
      headers: { 'Content-Type': 'text/html' },
    })
  }) as unknown as typeof fetch
const reply = (body: unknown, stop = 'end_turn') => ({
  stop_reason: stop,
  model: 'claude-sonnet-5-5',
  content: [{ type: 'text', text: JSON.stringify(body) }],
})
const mockClient = (create: ReturnType<typeof vi.fn>) =>
  vi
    .spyOn(ai, 'getAnthropicClient')
    .mockReturnValue({ beta: { messages: { create } } } as unknown as ReturnType<
      typeof ai.getAnthropicClient
    >)

let dir = ''
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('Thu thập nhiều trang cho một ưu đãi', () => {
  const home = 'https://www.cloudflare.com/startups/'
  const html = (links: string[]) =>
    '<html><body><nav><a href="/x">Menu</a></nav><main>' +
    links.map((l) => '<a href="' + l + '">' + l + '</a>').join('') +
    '</main></body></html>'

  it('chỉ chọn liên kết cùng tên miền, HTTPS, ưu tiên đăng ký/điều kiện, tối đa 3', () => {
    const links = relatedLinks(
      html([
        '/startups/apply/',
        '/startups/eligibility/',
        '/startups/faq/',
        '/startups/terms/',
        '/startups/credits-overview/',
        'https://evil.example/apply',
        'http://www.cloudflare.com/apply-insecure',
        '/files/terms.pdf',
        'mailto:a@b.c',
        '/about-us/',
        '/startups/',
      ]),
      home,
    )
    expect(links).toHaveLength(3)
    expect(links.every((l) => l.startsWith('https://www.cloudflare.com/'))).toBe(true)
    expect(links.join(' ')).not.toMatch(/evil|insecure|\.pdf|about-us/)
    expect(links).not.toContain(home)
    expect(links.join(' ')).toMatch(/apply|eligib|faq|terms/)
  })

  it('đọc trang chính + trang con, gắn nhãn URL, và bỏ trang bị robots chặn', async () => {
    const request = site(
      {
        [home]: html(['/startups/apply/', '/startups/terms/']) + 'Main page text',
        'https://www.cloudflare.com/startups/apply/': 'How to apply step text',
        'https://www.cloudflare.com/startups/terms/': 'Terms text',
      },
      'User-agent: *\nDisallow: /startups/terms/',
    )
    const source = await gather('cf', request)
    expect(source).toContain('[' + home + ']')
    expect(source).toContain('Main page text')
    expect(source).toContain('How to apply step text')
    expect(source).not.toContain('Terms text')
    expect(request).not.toHaveBeenCalledWith(
      'https://www.cloudflare.com/startups/terms/',
      expect.anything(),
    )
  })

  it('trang con lỗi chỉ làm nguồn ngắn hơn; trang chính bị chặn hoặc lỗi thì không có nguồn', async () => {
    const ok = await gather('cf', site({ [home]: html(['/startups/apply/']) + 'Main page text' }))
    expect(ok).toContain('Main page text')
    expect(await gather('cf', site({ [home]: 'x' }, 'User-agent: *\nDisallow: /'))).toBeNull()
    expect(await gather('cf', site({}))).toBeNull()
  })
})

describe('Kiểm bám nguồn', () => {
  const g = guideOf('cf', now)
  it('số tiền/năm/ngày không có trong nguồn bị bắt; số nhỏ và dấu phân cách VN/EN thì không', () => {
    expect(ungrounded(g, 'Up to $250,000 in credits')).toEqual([])
    const withNumbers = {
      ...g,
      summary: 'Tối đa 250.000 USD trong 12 tháng, 3 bước',
    }
    expect(ungrounded(withNumbers, 'Up to $250,000 in credits for 1 year')).toEqual([])
    expect(ungrounded({ ...g, summary: 'Tặng 500.000 USD' }, 'Up to $250,000 in credits')).toEqual([
      '500.000',
    ])
    expect(ungrounded({ ...g, summary: 'Hạn năm 2031' }, 'Up to $250,000')).toEqual(['2031'])
  })
  it('hợp đồng chặn liên kết, email và HTML trong văn bản AI', () => {
    for (const bad of ['Xem https://evil.example', 'Gửi a@b.c', 'Mở www.evil.example', '<b>x</b>'])
      expect(guideSchema.safeParse({ ...g, summary: bad }).success).toBe(false)
    expect(guideSchema.safeParse(g).success).toBe(true)
  })
})

describe('Viết hướng dẫn bằng Sonnet', () => {
  const source = '[https://x/] Up to $250,000 in credits for eligible startups'
  it('một lượt gọi claude-sonnet-5-5 ở mức medium, kèm schema và đếm token', async () => {
    const create = vi.fn().mockResolvedValue(reply(content))
    const recorded = vi.spyOn(health, 'recordAnthropicOutcome')
    mockClient(create)
    const guide = await writeGuide(offer('cf'), source, 'fake', '2026-12-14', now)
    expect(guide).toMatchObject({ id: 'cf', basis: hashSource(source) })
    expect(create).toHaveBeenCalledTimes(1)
    const body = create.mock.calls[0]?.[0]
    expect(body).toMatchObject({
      model: 'claude-sonnet-5-5',
      max_tokens: guideRoute.maxTokens,
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
    })
    expect(JSON.stringify(body.messages)).toContain('Up to $250,000')
    expect(guideRoute.model).toBe('claude-sonnet-5-5')
    expect(recorded.mock.calls).toEqual([[{ kind: 'success' }, 'offers']])
  })
  it('từ chối câu trả lời cụt hoặc số liệu không bám nguồn', async () => {
    const run = (body: unknown, stop?: string) => {
      mockClient(vi.fn().mockResolvedValue(reply(body, stop)))
      return writeGuide(offer('cf'), source, 'fake', '2026-12-14', now)
    }
    await expect(run(content, 'max_tokens')).rejects.toThrow('incomplete')
    await expect(run({ ...content, summary: 'Tặng 900.000 USD tín dụng' })).rejects.toThrow(
      'ungrounded',
    )
    await expect(run({ ...content, steps: [content.steps[0]] })).rejects.toThrow()
  })
  it('model viết dư số mục hoặc độ dài thì cắt cho vừa schema thay vì bỏ cả bản', async () => {
    const cautions = [
      'Lưu ý 1',
      'Lưu ý 2',
      'Lưu ý 3',
      'Lưu ý 4',
      'Lưu ý 5',
      'Đối chiếu lại trang chính thức',
    ]
    const over = {
      ...content,
      summary: 'x'.repeat(500),
      eligibility: Array.from({ length: 8 }, (_, i) => 'Điều kiện ' + i),
      steps: Array.from({ length: 10 }, (_, i) => ({
        title: 'Bước ' + i,
        detail: 'y'.repeat(600),
      })),
      documents: Array.from({ length: 9 }, (_, i) => 'Giấy tờ ' + i),
      cautions,
      notStated: Array.from({ length: 6 }, (_, i) => 'Chưa rõ ' + i),
    }
    mockClient(vi.fn().mockResolvedValue(reply(over)))
    const guide = await writeGuide(offer('cf'), source, 'fake', '2026-12-14', now)
    expect(guide.summary).toHaveLength(400)
    expect(guide.summary.endsWith('…')).toBe(true)
    expect(guide.eligibility).toHaveLength(6)
    expect(guide.steps).toHaveLength(8)
    expect(guide.steps[0]?.detail).toHaveLength(420)
    expect(guide.documents).toHaveLength(6)
    expect(guide.notStated).toHaveLength(4)
    expect(guide.cautions).toEqual([...cautions.slice(0, 4), 'Đối chiếu lại trang chính thức'])
    expect(guideSchema.safeParse(guide).success).toBe(true)
  })
  it('scrub gỡ liên kết/email/thẻ HTML nhưng giữ tên miền dạng chữ', () => {
    expect(scrub('Xem https://www.mongodb.com/startups để nộp')).toBe(
      'Xem mongodb.com/startups để nộp',
    )
    expect(scrub('Gửi thư tới startups@mongodb.com')).toBe('Gửi thư tới startups (at) mongodb.com')
    expect(scrub('Bấm <b>Apply</b> ở trang')).toBe('Bấm bApply/b ở trang')
    expect(scrub('Không có gì cần gỡ')).toBe('Không có gì cần gỡ')
  })
  it('đầu ra có địa chỉ/email trong câu thành bản hợp lệ thay vì bị bỏ cả bản', async () => {
    const withLinks = {
      ...content,
      steps: [
        {
          title: 'Mở trang đăng ký',
          detail: 'Vào https://www.mongodb.com/startups rồi chọn Apply.',
        },
        { title: 'Gửi hồ sơ', detail: 'Hỏi thêm qua email startups@mongodb.com nếu cần.' },
      ],
    }
    mockClient(vi.fn().mockResolvedValue(reply(withLinks)))
    const guide = await writeGuide(offer('cf'), source, 'fake', '2026-12-14', now)
    expect(guideSchema.safeParse(guide).success).toBe(true)
    expect(JSON.stringify(guide)).not.toMatch(/https?:|www\.|@|[<>]/i)
    expect(guide.steps[0]?.detail).toBe('Vào mongodb.com/startups rồi chọn Apply.')
  })
  it('fit giữ nguyên nội dung đã vừa', () => {
    expect(fit(content)).toEqual(content)
  })
})

describe('Điều phối từng ưu đãi', () => {
  const page = (id: string) => 'Up to $250,000 in credits ' + id
  const pages = {
    'https://www.cloudflare.com/startups/': page('cf'),
    'https://education.github.com/pack': page('pack'),
  }
  const offers = [offer('cf'), offer('pack')]

  it('MỖI ưu đãi một lượt gọi riêng, ghi sau từng bản, lần sau dùng lại bản còn mới', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const write = vi.fn(async (o: Offer, src: string, _k: string, _d: string, at: Date) =>
      guideOf(o.id, at, hashSource(src)),
    )
    const request = site(pages)
    expect(await buildGuides(offers, dir, 'k', '2026-12-14', request, write, () => now)).toEqual({
      written: 2,
      failed: 0,
      total: 2,
    })
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls.map((c) => c[0].id)).toEqual(['cf', 'pack'])
    expect((await readGuides(dir)).map((g) => g.id)).toEqual(['cf', 'pack'])
    const later = () => new Date(+now + 86400000)
    await buildGuides(offers, dir, 'k', '2026-12-15', request, write, later)
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('lỗi một ưu đãi không chặn ưu đãi khác và không xoá bản cũ', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    await publishGuides(dir, [guideOf('cf', new Date(+now - 20 * 86400000))])
    const write = vi.fn(async (o: Offer, src: string, _k: string, _d: string, at: Date) => {
      if (o.id === 'cf') throw Error('boom')
      return guideOf(o.id, at, hashSource(src))
    })
    const result = await buildGuides(offers, dir, 'k', '2026-12-14', site(pages), write, () => now)
    expect(result).toEqual({ written: 1, failed: 1, total: 2 })
    const saved = await readGuides(dir)
    expect(saved.map((g) => g.id).sort()).toEqual(['cf', 'pack'])
    expect(saved.find((g) => g.id === 'cf')?.basis).toBe('0123456789abcdef')
  })

  it('nguồn không tải được hoặc robots chặn thì không gọi AI', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const write = vi.fn()
    const result = await buildGuides(
      offers,
      dir,
      'k',
      '2026-12-14',
      site(pages, 'User-agent: *\nDisallow: /'),
      write,
      () => now,
    )
    expect(write).not.toHaveBeenCalled()
    expect(result).toEqual({ written: 0, failed: 2, total: 2 })
  })

  it('quy tắc làm mới: nội dung y hệt giữ 14 ngày, nội dung đổi chỉ viết lại sau 3 ngày', () => {
    const day = 86400000
    const old = guideOf('cf', new Date(+now - 5 * day), 'aaaaaaaaaaaaaaaa')
    expect(fresh(undefined, 'a', +now)).toBe(false)
    expect(fresh(old, 'aaaaaaaaaaaaaaaa', +now)).toBe(true)
    expect(fresh(old, 'bbbbbbbbbbbbbbbb', +now)).toBe(false)
    expect(fresh({ ...old, generatedAt: new Date(+now - day).toISOString() }, 'b', +now)).toBe(true)
    expect(
      fresh({ ...old, generatedAt: new Date(+now - 15 * day).toISOString() }, old.basis, +now),
    ).toBe(false)
  })
})

describe('Khoá viết hướng dẫn và giai đoạn hằng ngày', () => {
  it('mỗi cửa sổ 45 phút chỉ một người giữ khoá; sang cửa sổ sau thì khoá cũ tự hết và bị dọn', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const t0 = 100 * guideWindowMs + 1000
    const first = await claimGuides(dir, t0)
    expect(first).toBe(100)
    expect(await claimGuides(dir, t0 + 60000)).toBeNull()
    expect(await claimGuides(dir, t0 + guideWindowMs - 2000)).toBeNull()
    // Hai tiến trình tranh nhau cùng lúc: đúng một bên thắng.
    const racers = await Promise.all([
      claimGuides(dir, t0 + guideWindowMs),
      claimGuides(dir, t0 + guideWindowMs),
    ])
    expect(racers.filter((r) => r === 101)).toHaveLength(1)
    expect(racers.filter((r) => r === null)).toHaveLength(1)
    expect(await readdir(dir)).toEqual(['guides-101.lock'])
    await releaseGuides(dir, 101)
    expect(await claimGuides(dir, t0 + guideWindowMs)).toBe(101)
  })

  it('guideDay không bao giờ ném lỗi và luôn nhả khoá', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    await publish(dir, [{ ...offer('cf'), checkedAt: new Date().toISOString() }])
    const write = vi.fn().mockRejectedValue(Error('boom'))
    await expect(
      guideDay('k', dir, site({ 'https://www.cloudflare.com/startups/': 'x' }), write),
    ).resolves.toBe('partial')
    expect(await claimGuides(dir)).not.toBeNull()
  })

  it('không có khoá API hoặc không có ưu đãi thì không làm gì', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const request = vi.fn()
    await guideDay('', dir, request as unknown as typeof fetch)
    await guideDay('k', dir, request as unknown as typeof fetch)
    expect(request).not.toHaveBeenCalled()
  })
})

describe('GET /api/offers?guide=', () => {
  const call = (query: string) =>
    handler(new Request('http://localhost/api/offers' + query, { method: 'GET' }))
  it('chỉ phát hướng dẫn của ưu đãi đang hiển thị; danh sách cũ vẫn như trước', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    vi.stubEnv('OFFERS_DIR', dir)
    const fresh = new Date()
    await publish(dir, [{ ...offer('cf'), checkedAt: fresh.toISOString() }])
    await publishGuides(dir, [guideOf('cf', fresh), guideOf('pack', fresh)])
    const list = await call('')
    expect(list.status).toBe(200)
    expect(await list.json()).toHaveLength(1)
    const ok = await call('?guide=cf')
    expect(ok.status).toBe(200)
    expect(ok.headers.get('Cache-Control')).toBe('no-store')
    expect(guideSchema.parse(await ok.json()).id).toBe('cf')
    // pack có hướng dẫn nhưng ưu đãi không còn hiển thị → 404
    expect((await call('?guide=pack')).status).toBe(404)
    expect((await call('?guide=notaprogram')).status).toBe(404)
    expect((await call('?guide=__proto__')).status).toBe(404)
  })
  it('đang chuẩn bị (chưa có guides.json) → 404; sai phương thức → 405; tệp hỏng → 503', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    vi.stubEnv('OFFERS_DIR', dir)
    await publish(dir, [{ ...offer('cf'), checkedAt: new Date().toISOString() }])
    expect((await call('?guide=cf')).status).toBe(404)
    expect(
      (await handler(new Request('http://localhost/api/offers', { method: 'POST' }))).status,
    ).toBe(405)
    await writeFile(join(dir, 'guides.json'), '{not json')
    expect((await call('?guide=cf')).status).toBe(503)
  })
})

describe('Giảm RAM khi gom nguồn hướng dẫn', () => {
  it('lean gỡ script/style/svg/chú thích khỏi chuỗi trước khi dựng DOM và chặn trần', () => {
    const html =
      '<html><head><style>' +
      'a{}'.repeat(1000) +
      '</style></head><body><!-- ghi chú -->' +
      '<script>' +
      'x'.repeat(100000) +
      '</script><svg><path d="M0"/></svg><main>Chữ thật</main></body></html>'
    const out = lean(html)
    expect(out).toContain('Chữ thật')
    expect(out).not.toMatch(/<script|<style|<svg|ghi chú/)
    expect(out.length).toBeLessThan(200)
    expect(lean('a'.repeat(maxParseChars + 10)).length).toBe(maxParseChars)
  })

  it('trang nặng ~3 MB mã nhúng vẫn cho đúng chữ và liên kết', () => {
    const html =
      '<html><body><script>' +
      'y'.repeat(3_000_000) +
      '</script><main>Up to $250,000 ' +
      '<a href="/apply">Apply now</a></main></body></html>'
    expect(readableText(html)).toContain('Up to $250,000')
    expect(relatedLinks(html, 'https://www.cloudflare.com/startups/')).toEqual([
      'https://www.cloudflare.com/apply',
    ])
  })

  it('bản còn mới (< 3 ngày) khỏi tải lại nguồn', async () => {
    expect(young(undefined, +now)).toBe(false)
    expect(young(guideOf('cf', new Date(+now - 86400000)), +now)).toBe(true)
    expect(young(guideOf('cf', new Date(+now - 4 * 86400000)), +now)).toBe(false)
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    await publishGuides(dir, [guideOf('cf', now)])
    const request = vi.fn()
    const write = vi.fn()
    const result = await buildGuides(
      [offer('cf')],
      dir,
      'k',
      '2026-12-14',
      request as unknown as typeof fetch,
      write,
      () => now,
    )
    expect(request).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(result).toEqual({ written: 0, failed: 0, total: 1 })
  })
})

describe('Ghi lý do lỗi từng ưu đãi', () => {
  it('log id + lý do (cắt ngắn) khi viết lỗi và khi nguồn không tải được', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const write = vi.fn().mockRejectedValue(Error('ungrounded'))
    await buildGuides(
      [offer('cf'), offer('pack')],
      dir,
      'k',
      '2026-12-14',
      site({ 'https://www.cloudflare.com/startups/': 'x' }),
      write,
      () => now,
    )
    expect(warn).toHaveBeenCalledWith('[offers] guide failed', { id: 'cf', reason: 'ungrounded' })
    expect(warn).toHaveBeenCalledWith('[offers] guide skipped', { id: 'pack', reason: 'source' })
    warn.mockRestore()
  })
})

describe('Thử lại tới khi đủ hướng dẫn', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
  })
  afterEach(() => vi.useRealTimers())
  const pages = {
    'https://www.cloudflare.com/startups/': 'Up to $250,000 cf',
    'https://education.github.com/pack': 'Up to $250,000 pack',
  }
  const write = (fail: Set<string>) =>
    vi.fn(async (o: Offer, src: string, _k: string, _d: string, at: Date) => {
      if (fail.has(o.id)) throw Error('boom')
      return guideOf(o.id, at, hashSource(src))
    })

  it('guideDay trả complete / partial / skipped đúng', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    expect(await guideDay('', dir)).toBe('skipped')
    await publish(
      dir,
      [offer('cf'), offer('pack')].map((o) => ({ ...o, checkedAt: now.toISOString() })),
    )
    expect(await guideDay('k', dir, site(pages), write(new Set(['pack'])))).toBe('partial')
    // cửa sổ khoá đã nhả → lượt sau chỉ viết phần thiếu
    const second = write(new Set())
    expect(await guideDay('k', dir, site(pages), second)).toBe('complete')
    expect(second.mock.calls.map((c) => c[0].id)).toEqual(['pack'])
  })

  it('guideUntilDone ngủ giữa các lượt, dừng ngay khi đủ', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    await publish(
      dir,
      [offer('cf'), offer('pack')].map((o) => ({ ...o, checkedAt: now.toISOString() })),
    )
    const fail = new Set(['pack'])
    const w = vi.fn(async (o: Offer, src: string, _k: string, _d: string, at: Date) => {
      if (fail.has(o.id)) {
        fail.clear() // lượt sau thành công
        throw Error('boom')
      }
      return guideOf(o.id, at, hashSource(src))
    })
    const sleep = vi.fn(async () => undefined)
    await guideUntilDone('k', dir, site(pages), w, sleep)
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(guideWindowMs + 5 * 60000)
    expect((await readGuides(dir)).map((g) => g.id).sort()).toEqual(['cf', 'pack'])
  })

  it('luôn lỗi thì chỉ thử tối đa guideRetries lần', async () => {
    dir = await mkdtemp(join(tmpdir(), 'offers-'))
    await publish(
      dir,
      [offer('cf')].map((o) => ({ ...o, checkedAt: now.toISOString() })),
    )
    const w = write(new Set(['cf']))
    const sleep = vi.fn(async () => undefined)
    await guideUntilDone('k', dir, site(pages), w, sleep)
    expect(w).toHaveBeenCalledTimes(guideRetries)
    expect(sleep).toHaveBeenCalledTimes(guideRetries - 1)
  })
})
