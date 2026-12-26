import { describe, expect, it, vi } from 'vitest'
import {
  INCIDENT_KINDS,
  OUTCOME_LOOKBACK_MS,
  REASON_TEXT,
  assessAllAi,
  assessBackup,
  assessBudget,
  assessPrimaryAi,
  composeMail,
  describeIncident,
  dueNotice,
  markNotified,
  nextIncident,
  type Assessment,
  type Incident,
  type IncidentReason,
  type OutcomeRow,
} from './opsAlertRules.js'

const NOW = new Date('2026-12-25T10:00:00Z')
const MIN = 60_000
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MIN)
const later = (minutes: number) => ago(-minutes)

function row(
  provider: OutcomeRow['provider'],
  outcome: OutcomeRow['outcome'],
  minutesAgo: number,
  calls = 1,
  tier: OutcomeRow['tier'] = provider === 'anthropic' ? 'fast' : '',
): OutcomeRow {
  return { provider, tier, outcome, bucket: ago(minutesAgo), lastAt: ago(minutesAgo), calls }
}
const bad = (reason: IncidentReason, more: { at?: Date; tiers?: OutcomeRow['tier'][] } = {}) =>
  ({ state: 'bad', reason, ...more }) satisfies Assessment

// ── Mô phỏng cả vòng đời: lượt gọi thật + lời gọi kiểm mỗi 5 phút → thư ─────────────────────────

type Tier = OutcomeRow['tier']
type Outcome = OutcomeRow['outcome']
type Call = [minute: number, tier: Tier, outcome: Outcome, calls?: number]
const DAY = 1440
const REAL: Tier[] = ['fast', 'smart', 'offers']

/** Một lượt mỗi `step` phút trong [from, to). */
const every = (step: number, from: number, to: number, tier: Tier, outcome: Outcome): Call[] => {
  const calls: Call[] = []
  for (let m = from; m < to; m += step) calls.push([m, tier, outcome])
  return calls
}

function simulate(
  calls: Call[],
  minutes: number,
  probe: (minute: number) => 'ok' | 'key' | null = () => 'ok',
) {
  let incident: Incident | undefined
  const mails: string[] = []
  const texts: string[] = []
  const rows: OutcomeRow[] = []
  const add = (at: number, tier: Tier, outcome: Outcome, n = 1) => {
    // Đúng cách CSDL cộng dồn: một dòng cho mỗi khung 5 phút, chỉ còn giờ của lượt cuối.
    const bucket = later(Math.floor(at / 5) * 5)
    const found = rows.find(
      (r) => r.tier === tier && r.outcome === outcome && r.bucket.getTime() === bucket.getTime(),
    )
    if (found) {
      found.calls += n
      found.lastAt = later(at)
    } else rows.push({ provider: 'anthropic', tier, outcome, bucket, lastAt: later(at), calls: n })
  }
  const queue = [...calls].sort((a, b) => a[0] - b[0])
  for (let m = 0; m <= minutes; m += 5) {
    while (queue[0] && queue[0][0] <= m) add(...queue.shift()!)
    const probed = probe(m)
    if (probed) add(m, 'probe', probed)
    const now = later(m)
    const assessment = assessPrimaryAi({
      configured: true,
      rows: rows.filter((r) => r.lastAt.getTime() >= now.getTime() - OUTCOME_LOOKBACK_MS),
      openTiers: incident?.isOpen ? incident.tiers : [],
      now,
    })
    incident = nextIncident('primary_ai', incident, assessment, now)
    const notice = dueNotice(incident)
    if (!notice) continue
    mails.push(`${m}:${notice.type}`)
    texts.push(composeMail([notice], 'x').text)
    incident = markNotified(notice, now)
  }
  return { mails, texts, incident: incident! }
}
const dead = () => 'key' as const
const types = (mails: string[]) => mails.map((m) => m.split(':')[1])
/** Số thư trong khoảng 24 giờ nhiều thư nhất. */
const busiestDay = (mails: string[]) => {
  const at = mails.map((m) => Number(m.split(':')[0]))
  return Math.max(0, ...at.map((t) => at.filter((x) => x >= t && x < t + DAY).length))
}

// Các ca mô phỏng nhiều ngày: vài giây khi máy rảnh, quá 5 giây khi chạy chung cả bộ (AUD-TEST-007).
vi.setConfig({ testTimeout: 30_000 })

describe('AI chính — bất biến', () => {
  // (a) Hỏng kéo dài thì luôn có thư, và còn lỗi mới thì còn nhắc.
  it.each<[string, Call[], ((m: number) => 'ok' | 'key' | null)?]>([
    ['401 mà lời gọi kiểm vẫn trả 200', every(20, 0, 3 * DAY, 'fast', 'key')],
    ['401 mà không gọi kiểm được', every(20, 0, 3 * DAY, 'fast', 'key'), () => null],
    ['hết số dư', every(20, 0, 3 * DAY, 'smart', 'credit')],
    ['thiếu quyền', every(20, 0, 3 * DAY, 'smart', 'permission')],
    ['sai tên model, 4 lượt mỗi giờ', every(15, 0, 3 * DAY, 'fast', 'error')],
    ['hết giờ, một buổi ngắn mỗi 3 giờ', every(180, 0, 3 * DAY, 'fast', 'transient')],
    [
      'loại lỗi xen kẽ',
      [...every(40, 0, 3 * DAY, 'fast', 'key'), ...every(40, 20, 3 * DAY, 'fast', 'transient')],
    ],
    [
      'một nhóm hỏng, nhóm khác đông và chạy tốt',
      [...every(1, 0, 3 * DAY, 'fast', 'ok'), ...every(30, 0, 3 * DAY, 'smart', 'error')],
    ],
    [
      '60% lỗi xen lượt được, nhóm khác chạy tốt',
      [
        ...every(1, 0, 3 * DAY, 'fast', 'ok'),
        ...every(10, 0, 3 * DAY, 'smart', 'ok'),
        ...every(6, 3, 3 * DAY, 'smart', 'error'),
      ],
    ],
    ['khoá chết mà không ai dùng', [], dead],
    [
      '401 dày ở một nhóm trong khi nhóm khác vẫn chạy được',
      [...every(1, 0, 3 * DAY, 'fast', 'ok'), ...every(10, 0, 3 * DAY, 'smart', 'key')],
    ],
  ])('(a) %s: có thư và còn nhắc', (_name, calls, probe) => {
    const { mails, incident } = simulate(calls, 3 * DAY, probe)
    expect(mails[0]).toMatch(/:start$/)
    expect(types(mails).filter((t) => t === 'reminder').length).toBeGreaterThanOrEqual(1)
    expect(types(mails)).not.toContain('resolved')
    expect(incident.isOpen).toBe(true)
  })

  it('(a) khoá bị từ chối ở cả lượt thật lẫn lời gọi kiểm: báo ngay lượt kiểm đó', () => {
    expect(simulate([[62, 'smart', 'key']], 70, (m) => (m < 60 ? 'ok' : 'key')).mails).toEqual([
      '65:start',
    ])
    // Không ai dùng thì chờ lời gọi kiểm bị từ chối đủ lâu.
    expect(simulate([], 100, (m) => (m < 60 ? 'ok' : 'key')).mails).toEqual(['90:start'])
  })

  // (b) Hết thì đóng, một thư hồi phục, không nhắc nữa.
  const outage = (outcome: Outcome) => every(5, 0, 60, 'fast', outcome)
  it.each<[string, Call[]]>([
    ['401', outage('key')],
    ['hết số dư', outage('credit')],
    ['lỗi khác', outage('error')],
    ['nhóm khác có một lượt lỗi lẻ không ai dùng lại', [[1, 'smart', 'error'], ...outage('error')]],
    [
      'nhóm khác có vài lượt lỗi lẻ',
      [[1, 'offers', 'key'], [9, 'offers', 'error'], ...outage('key')],
    ],
  ])('(b) %s, rồi chạy lại được: đóng và thôi nhắc', (_name, broken) => {
    const { mails, incident } = simulate(
      [...broken, ...every(30, 70, 4 * DAY, 'fast', 'ok')],
      4 * DAY,
    )
    expect(types(mails)).toEqual(['start', 'resolved'])
    expect(Number(mails[1]!.split(':')[0])).toBeLessThan(180)
    expect(incident.isOpen).toBe(false)
  })

  // Khoá dùng chung: nhóm chỉ lỗi vì khoá không phải tự chạy lại được mới coi là hết.
  const used = (from: number, to: number, outcome: Outcome): Call[] => [
    ...every(10, from, to, 'fast', outcome),
    ...every(10, from, to, 'smart', outcome),
  ]
  const between = (from: number, to: number) => (m: number) =>
    m >= from && m < to ? ('key' as const) : ('ok' as const)
  it.each<[string, Call[]]>([
    ['Ưu đãi có đúng một lượt 401', [[240, 'offers', 'key']]],
    ['nhóm ít dùng có đủ 5 lượt 401 rồi không ai dùng lại', every(60, 0, 780, 'offers', 'key')],
    [
      'Ưu đãi có một lượt lỗi khác từ trước',
      [
        [0, 'offers', 'error'],
        [240, 'offers', 'key'],
      ],
    ],
  ])('(b) khoá chết 13 giờ, %s: sửa xong thì đóng trong khoảng một giờ', (_name, rare) => {
    const { mails, incident } = simulate(
      [...used(0, 780, 'key'), ...used(780, 2 * DAY, 'ok'), ...rare],
      2 * DAY,
      between(0, 780),
    )
    expect(types(mails)).toEqual(['start', 'resolved'])
    expect(Number(mails[1]!.split(':')[0])).toBeLessThanOrEqual(780 + 70)
    expect(incident.isOpen).toBe(false)
  })

  it('(a) khoá chết lần hai sau khi đã sửa: có thư ngay, dù Ưu đãi chưa quét lại', () => {
    const { mails } = simulate(
      [
        ...used(0, 360, 'key'),
        [240, 'offers', 'key'],
        ...used(360, 540, 'ok'),
        ...used(540, DAY, 'key'),
      ],
      DAY,
      (m) => (m < 360 || m >= 540 ? 'key' : 'ok'),
    )
    expect(types(mails)).toEqual(['start', 'resolved', 'start'])
    expect(mails[2]).toBe('540:start')
  })

  it('(b) nhiều nhóm hỏng vì khoá: một nhóm chạy lại được là đủ, vì khoá dùng chung', () => {
    const calls: Call[] = [...outage('key'), ...every(5, 0, 60, 'smart', 'key')]
    const { mails, texts } = simulate([...calls, [90, 'fast', 'ok']], 300)
    expect(types(mails)).toEqual(['start', 'resolved'])
    // Nhóm smart chưa tự chạy lại: thư không được nói là đã thấy.
    expect(texts[1]).toContain('Nơi chỉ lỗi vì khoá')
    // Lỗi khác thì khoá tốt không nói lên gì.
    const errors = calls.map(([m, tier]): Call => [m, tier, 'error'])
    expect(simulate([...errors, [90, 'fast', 'ok']], 300).incident).toMatchObject({
      isOpen: true,
      tiers: ['smart'],
    })
  })

  it('(b)(e) hết số dư cũng là lỗi chung của tài khoản: nạp xong, nơi khác chạy được là đủ', () => {
    const { mails, texts, incident } = simulate(
      [
        ...used(0, 2 * DAY, 'credit'),
        // Hai đêm quét Ưu đãi, đêm sau đủ lượt để nhóm này bị tính là hỏng.
        [300, 'offers', 'credit'],
        ...every(10, 300 + DAY, 360 + DAY, 'offers', 'credit'),
        ...used(2 * DAY, 3 * DAY, 'ok'),
      ],
      3 * DAY,
    )
    expect(types(mails)).toEqual(['start', 'reminder', 'resolved'])
    expect(Number(mails[2]!.split(':')[0])).toBeLessThanOrEqual(2 * DAY + 70)
    expect(texts[2]).toContain('Nơi chỉ lỗi vì khoá hoặc số dư')
    expect(incident.isOpen).toBe(false)
  })

  it('(e) một nhóm đổi loại lỗi: việc cần làm theo lượt lỗi cuối', () => {
    const turned = (first: Outcome, then: Outcome) =>
      simulate([...every(10, 0, 100, 'fast', first), ...every(10, 100, 150, 'fast', then)], 150)
    const { incident, texts } = turned('key', 'credit')
    expect(incident.reason).toBe('credit')
    expect(texts.at(-1)).toContain('Nạp thêm số dư')
    expect(turned('credit', 'key').incident.reason).toBe('key')
  })

  it('(c) một lượt 401 lẻ, nhiều ngày sau lời gọi kiểm lỗi một lần: không phải khoá hỏng', () => {
    expect(simulate([[100, 'smart', 'key']], 6 * DAY, between(5 * DAY, 5 * DAY + 5)).mails).toEqual(
      [],
    )
  })

  it('(e) một lượt được chen giữa loạt lỗi không thành thư hồi phục', () => {
    const faults = every(18, 0, 109, 'smart', 'error')
    const { mails } = simulate([...faults, [108.5, 'smart', 'ok']], 300)
    // Chỉ đóng khi đã một giờ không còn lỗi nào (lỗi cuối ở phút 108).
    expect(mails).toEqual(['75:start', '170:resolved'])
    // Còn lỗi thì còn mở.
    const still = simulate(
      [
        ...every(15, 0, DAY, 'smart', 'error'),
        ...every(67, 8.5, DAY, 'smart', 'ok'),
        ...every(5, 0, DAY, 'fast', 'ok'),
      ],
      DAY,
    )
    expect(types(still.mails)).not.toContain('resolved')
    expect(still.incident.isOpen).toBe(true)
  })

  it('(e) hai nhóm hỏng khác loại lỗi: lý do theo lượt lỗi cuối; nhóm mới có một lượt được vẫn còn trong danh sách', () => {
    const { incident } = simulate(
      [
        ...every(20, 0, 200, 'fast', 'credit'),
        ...every(10, 3, 200, 'smart', 'error'),
        [201, 'fast', 'ok'],
      ],
      205,
    )
    expect(incident).toMatchObject({ reason: 'high_error_rate', tiers: ['smart', 'fast'] })
    const credit = simulate(
      [...every(10, 0, 200, 'fast', 'error'), ...every(10, 3, 200, 'smart', 'credit')],
      200,
    )
    expect(credit.incident).toMatchObject({ reason: 'credit', tiers: ['fast', 'smart'] })
  })

  it('(b) hồi phục rồi mà vẫn có 2% lượt lỗi lẻ (lúc đông người): vẫn đóng được', () => {
    const { mails } = simulate(
      [
        ...outage('error'),
        ...every(1, 60, DAY, 'fast', 'ok'),
        ...every(50, 71, DAY, 'fast', 'error'),
      ],
      DAY,
    )
    expect(types(mails)).toEqual(['start', 'resolved'])
  })

  it('(b)(f) đã sửa mà chưa ai dùng lại: không nhắc, không khoe hồi phục; quá 7 ngày thì đóng im', () => {
    const fixed = simulate(outage('key'), 6 * DAY)
    expect(types(fixed.mails)).toEqual(['start'])
    expect(fixed.incident.isOpen).toBe(true)
    const old = simulate(outage('key'), 8 * DAY)
    expect(types(old.mails)).toEqual(['start'])
    expect(old.incident.isOpen).toBe(false)
  })

  it('(b) nhóm chưa gây sự cố không giữ sự cố, nhóm đã gây thì phải tự nó chạy lại được', () => {
    const calls: Call[] = [...outage('error'), ...every(10, 0, DAY, 'smart', 'ok')]
    const waiting = simulate(calls, DAY)
    expect(waiting.incident).toMatchObject({ isOpen: true, tiers: ['fast'] })
    expect(types(waiting.mails)).toEqual(['start'])
    expect(simulate([...calls, [300, 'fast', 'ok']], DAY).mails).toContain('300:resolved')
  })

  // (c) + (f): không có thư nào.
  it.each<[string, Call[], ((m: number) => 'ok' | 'key' | null)?]>([
    ['không ai dùng', []],
    ['không ai dùng, không gọi kiểm được', [], () => null],
    ['một lượt 401 mà không gọi kiểm được', [[100, 'fast', 'key']], () => null],
    ['lời gọi kiểm bị từ chối đúng một lần', [], (m) => (m === 100 ? 'key' : 'ok')],
    [
      '40 lượt lỗi trong vài phút',
      [
        [10, 'fast', 'transient', 20],
        [14, 'fast', 'transient', 20],
      ],
    ],
    [
      'một lượt mỗi loại lỗi',
      [
        [10, 'fast', 'key'],
        [40, 'fast', 'credit'],
        [90, 'fast', 'permission'],
      ],
    ],
    ['4 lượt lỗi lẻ trải cả ngày', every(300, 0, 1200, 'smart', 'error')],
    ['lỗi 40%', [...every(10, 0, DAY, 'fast', 'error'), ...every(6, 1, DAY, 'fast', 'ok')]],
    [
      // Cùng khung 5 phút: 9 lượt lỗi, một lượt được, một lượt lỗi. Chỉ chắc hai lượt lỗi liền nhau.
      'lượt được chen giữa khung 5 phút',
      [
        [10, 'fast', 'error', 9],
        [11, 'fast', 'ok', 30],
        [12, 'fast', 'error'],
        [50, 'fast', 'error'],
      ],
    ],
  ])('(c)(f) %s: không gửi thư', (_name, calls, probe) => {
    const { mails, incident } = simulate(calls, 2 * DAY, probe)
    expect(mails).toEqual([])
    expect(incident.isOpen).toBe(false)
  })

  it.each([35, 60, 130, 300, 500, 900])(
    '(d) chập chờn, đổi loại lỗi và nhóm liên tục, yên %i phút mỗi lần: tối đa 8 thư trong 24 giờ',
    (up) => {
      const kinds: Outcome[] = ['key', 'credit', 'permission', 'error', 'transient']
      for (const down of [35, 120, 300]) {
        const calls: Call[] = []
        for (let m = 0; m < 3 * DAY; m += 5) {
          const hour = Math.floor(m / 60)
          if (m % (down + up) >= down) REAL.forEach((t) => calls.push([m, t, 'ok']))
          else calls.push([m, REAL[hour % 3]!, kinds[hour % 5]!, 3])
        }
        const count = busiestDay(simulate(calls, 3 * DAY).mails)
        expect(count).toBeGreaterThan(0)
        expect(count).toBeLessThanOrEqual(8)
      }
    },
  )

  it('(e) thư nêu đúng nhóm hỏng, giờ lỗi cuối thật, và không khẳng định khi mới chỉ kiểm khoá', () => {
    // NOW là 17:00 giờ Việt Nam; lỗi cuối 17:55, chạy lại được 19:10.
    const { texts, mails } = simulate(
      [...every(5, 0, 60, 'smart', 'error'), [130, 'smart', 'ok']],
      300,
    )
    expect(mails).toEqual(['30:start', '130:resolved'])
    expect(texts[0]).toContain('Nơi bị lỗi: Bạn Đồng Hành, chấm bài và góp ý mã.')
    expect(texts[0]).toContain('lỗi lần cuối lúc 17:30')
    expect(texts[0]).not.toContain('trò chuyện')
    expect(texts[1]).toContain('Đã có lượt AI chính chạy được. Nơi từng bị lỗi: Bạn Đồng Hành')
    expect(texts[1]).toContain('lỗi lần cuối lúc 17:55')
    expect(texts[1]).toContain('đóng sự cố lúc 19:10')
    const probeOnly = simulate([], 200, (m) => (m < 60 ? 'key' : 'ok')).texts
    expect(probeOnly).toHaveLength(2)
    expect(probeOnly[1]).toContain('AI chính đã chấp nhận khoá.')
    expect(probeOnly[1]).not.toContain('lượt chạy được')
  })

  it('(e) thư hồi phục nêu cả lượt lỗi lẻ xảy ra trong lúc chờ đủ yên', () => {
    const { mails, texts } = simulate(
      [...outage('error'), [62, 'fast', 'ok', 50], [70, 'fast', 'error'], [75, 'fast', 'ok']],
      200,
    )
    expect(mails).toEqual(['30:start', '85:resolved'])
    expect(texts[1]).toContain('lỗi lần cuối lúc 18:10')
  })

  it('(e) nhóm mới hỏng thêm thì báo thêm một thư; lỗi cả khoá thì không báo từng nhóm', () => {
    const more = (outcome: Outcome): Call[] => [
      ...every(10, 0, 600, 'offers', outcome),
      ...every(10, 200, 600, 'smart', outcome),
    ]
    const errors = simulate(more('error'), 600)
    expect(errors.mails).toEqual(['40:start', '240:start'])
    expect(errors.texts[1]).toContain('Bạn Đồng Hành')
    expect(simulate(more('permission'), 600).mails).toEqual(['40:start', '240:start'])
    expect(simulate(more('credit'), 600).mails).toEqual(['40:start'])
  })
})

describe('AI chính — đánh giá một lượt', () => {
  const primary = (rows: OutcomeRow[], over: Partial<Parameters<typeof assessPrimaryAi>[0]> = {}) =>
    assessPrimaryAi({ configured: true, rows, openTiers: [], now: NOW, ...over })
  const errors = (count: number, step: number) =>
    Array.from({ length: count }, (_, i) => row('anthropic', 'error', i * step + 1))

  it('đúng ngưỡng: 5 lượt liền trải 30 phút', () => {
    expect(primary(errors(5, 7.5))).toEqual(bad('high_error_rate', { at: ago(1), tiers: ['fast'] }))
    expect(primary(errors(4, 20)).state).toBe('ok')
    expect(primary(errors(5, 7)).state).toBe('ok')
  })

  it('đúng ngưỡng: 50% của một giờ, tính riêng từng nhóm', () => {
    const faults = [row('anthropic', 'error', 35, 3), row('anthropic', 'error', 5, 3)]
    expect(primary([...faults, row('anthropic', 'ok', 1, 6)]).state).toBe('bad')
    expect(primary([...faults, row('anthropic', 'ok', 1, 7)]).state).toBe('ok')
    expect(
      primary([...faults, row('anthropic', 'ok', 1), row('anthropic', 'ok', 1, 99, 'smart')]).state,
    ).toBe('bad')
    // Ra khỏi khoảng một giờ thì thôi tính.
    expect(primary([...faults, row('anthropic', 'ok', 1)], { now: later(26) }).state).toBe('ok')
  })

  it('thiếu khoá là sự cố ngay; điền lại thì phải có lời gọi kiểm hoặc lượt thật chạy được', () => {
    const missing = row('anthropic', 'key', 5, 1, 'probe')
    expect(primary([missing], { configured: false })).toEqual(
      bad('missing_key', { at: NOW, tiers: ['probe'] }),
    )
    expect(primary([missing], { openTiers: ['probe'] }).state).toBe('unknown')
    for (const tier of ['probe', 'smart'] as const)
      expect(
        primary([missing, row('anthropic', 'ok', 1, 2, tier)], { openTiers: ['probe'] }),
      ).toEqual({ state: 'ok', at: ago(5) })
  })

  it('401 cũ ở một nhóm mà nhóm khác đã chạy được sau đó: lời gọi kiểm lỗi một lần không mở sự cố', () => {
    const rows = [
      row('anthropic', 'key', 500, 1, 'smart'),
      row('anthropic', 'ok', 3),
      row('anthropic', 'key', 0, 1, 'probe'),
    ]
    expect(primary(rows).state).toBe('ok')
  })

  it('AI dự phòng chạy tốt không nói gì về AI chính', () => {
    expect(primary([...errors(5, 10), row('groq', 'ok', 0, 50)]).state).toBe('bad')
  })
})

describe('mọi AI', () => {
  const all = (rows: OutcomeRow[], over: Partial<Parameters<typeof assessAllAi>[0]> = {}) =>
    assessAllAi({ configured: ['anthropic', 'groq'], rows, openLastBadAt: null, now: NOW, ...over })
  const both = [
    row('anthropic', 'key', 14),
    row('anthropic', 'key', 4),
    row('groq', 'error', 13),
    row('groq', 'error', 3),
  ]

  it('mọi bên đều hỏng ≥ 2 lần trải ≥ 10 phút sau lượt được gần nhất → xấu', () => {
    expect(all([row('groq', 'ok', 20), ...both])).toEqual(bad('all_failing', { at: ago(3) }))
    // Hai lượt lỗi, hai lượt được trong một giờ: vẫn là lỗi quá nửa. Ba lượt được thì hết.
    expect(all([...both, row('groq', 'ok', 1, 2)]).state).toBe('unknown')
    expect(all([...both, row('groq', 'ok', 1, 3)])).toEqual({ state: 'ok', at: ago(3) })
    // Cả hai bên lại lỗi sau lượt được đó: chưa đủ để mở, cũng không phải là đã hết.
    expect(all([...both, row('groq', 'ok', 8)]).state).toBe('unknown')
  })

  it('một bên chưa hỏng, hỏng một lần, hoặc chỉ chớp nhoáng → chưa kết luận', () => {
    expect(all(both.slice(0, 2)).state).toBe('unknown')
    expect(all(both.slice(0, 3)).state).toBe('unknown')
    expect(all(both, { configured: ['anthropic', 'groq', 'gemini'] }).state).toBe('unknown')
    expect(all([row('anthropic', 'transient', 5, 4), row('groq', 'error', 5, 4)]).state).toBe(
      'unknown',
    )
  })

  it('đúng ngưỡng: lượt lỗi mỗi bên trải 10 phút thì báo, 9 phút thì chưa', () => {
    const spread = (minutes: number) => [
      row('anthropic', 'key', 20),
      row('anthropic', 'key', 5),
      row('groq', 'error', 3 + minutes),
      row('groq', 'error', 3),
    ]
    expect(all(spread(9)).state).toBe('unknown')
    expect(all(spread(10)).state).toBe('bad')
  })

  it('lời gọi kiểm khoá và mục Ưu đãi không chứng minh người dùng nhận được trả lời', () => {
    for (const tier of ['probe', 'offers'] as const)
      expect(all([...both, row('anthropic', 'ok', 1, 1, tier)]).state).toBe('bad')
  })

  it('không cấu hình AI nào → xấu; điền khoá lại thì phải có lượt chạy được mới hết', () => {
    expect(all([], { configured: [] })).toEqual(bad('no_provider'))
    expect(all([row('groq', 'ok', 90)], { openLastBadAt: ago(60) }).state).toBe('unknown')
    expect(all([row('groq', 'ok', 30)], { openLastBadAt: ago(60) }).state).toBe('ok')
    // Lỗi cũ từ trước sự cố không kéo lùi giờ lỗi cuối.
    const old = [row('groq', 'error', 300), row('groq', 'ok', 30)]
    expect(all(old, { openLastBadAt: ago(60) })).toEqual({ state: 'ok', at: ago(60) })
  })

  it('(e) hai bên cùng chạy lại: giờ lỗi cuối là lượt lỗi muộn nhất của cả hai', () => {
    const rows = [
      row('anthropic', 'key', 20),
      row('anthropic', 'ok', 8, 3),
      row('groq', 'error', 12),
      row('groq', 'ok', 8, 3),
    ]
    expect(all(rows, { openLastBadAt: ago(60) })).toEqual({ state: 'ok', at: ago(12) })
    const swapped = all(rows, { openLastBadAt: ago(60), configured: ['groq', 'anthropic'] })
    expect(swapped).toEqual({ state: 'ok', at: ago(12) })
  })

  it('(e) lượt được của bên này không xoá lỗi khoá của bên kia', () => {
    const rows = [
      row('anthropic', 'ok', 40, 3),
      row('anthropic', 'key', 10),
      row('groq', 'error', 8, 3),
      row('groq', 'ok', 5),
    ]
    expect(all(rows, { openLastBadAt: ago(60) }).state).toBe('unknown')
  })

  type AnyCall = [
    minute: number,
    provider: OutcomeRow['provider'],
    outcome: Outcome,
    calls?: number,
  ]
  const run = (step: number, from: number, to: number, p: AnyCall[1], outcome: Outcome) =>
    every(step, from, to, '', outcome).map(([m]): AnyCall => [m, p, outcome])
  function simulateAll(calls: AnyCall[], minutes: number) {
    let incident: Incident | undefined
    const mails: string[] = []
    const texts: string[] = []
    for (let m = 0; m <= minutes; m += 5) {
      const now = later(m)
      const kept = calls.filter(([at]) => at <= m && (m - at) * MIN <= OUTCOME_LOOKBACK_MS)
      const rows = kept.map(([at, p, o, n]) => row(p, o, -at, n))
      const openLastBadAt = incident?.isOpen ? incident.lastBadAt : null
      incident = nextIncident('all_ai', incident, all(rows, { openLastBadAt, now }), now)
      const notice = dueNotice(incident)
      if (!notice) continue
      mails.push(`${m}:${notice.type}`)
      texts.push(composeMail([notice], 'x').text)
      incident = markNotified(notice, now)
    }
    return { mails, texts, incident: incident! }
  }
  const allDown = (from: number, to: number) => [
    ...run(10, from, to, 'anthropic', 'key'),
    ...run(10, from + 1, to, 'groq', 'error'),
  ]

  it('(e) một lượt được chen giữa rồi mọi AI lại lỗi: không báo hồi phục', () => {
    const again: AnyCall[] = [
      ...allDown(0, 60),
      [62, 'groq', 'ok'],
      [88, 'anthropic', 'key'],
      [89, 'groq', 'error'],
    ]
    // Phút 90 đã yên đủ 30 phút sau lần hỏng trước, nhưng lượt gần nhất ở cả hai bên đều lỗi.
    expect(simulateAll(again, 95).mails).toEqual(['15:start'])
    const { mails, incident } = simulateAll([...again, ...allDown(100, DAY)], DAY)
    expect(types(mails)).toEqual(['start'])
    expect(incident.isOpen).toBe(true)
  })

  it('(e) lượt được là lượt mới nhất nhưng một giờ qua bên đó lỗi quá nửa: chờ thêm', () => {
    // Lượt lỗi cuối của groq ở phút 51, nên phút 115 mới hết một giờ.
    expect(simulateAll([...allDown(0, 60), [95, 'groq', 'ok']], 200).mails).toEqual([
      '15:start',
      '115:resolved',
    ])
  })

  it('(b)(e) một bên chạy lại được là hết, dù bên kia còn chết; giờ lỗi cuối tính cả lượt lỗi sau cùng', () => {
    // NOW là 17:00 giờ Việt Nam. Groq được ở phút 62, lỗi lại phút 70, rồi chạy hẳn từ phút 75.
    const { mails, texts, incident } = simulateAll(
      [
        ...allDown(0, 60),
        ...run(10, 60, DAY, 'anthropic', 'key'),
        [62, 'groq', 'ok'],
        [70, 'groq', 'error'],
        ...run(10, 75, DAY, 'groq', 'ok'),
      ],
      DAY,
    )
    expect(types(mails)).toEqual(['start', 'resolved'])
    expect(Number(mails[1]!.split(':')[0])).toBeLessThanOrEqual(130)
    expect(incident.isOpen).toBe(false)
    expect(texts[1]).toContain('lỗi lần cuối lúc 18:10')
    expect(texts[1]).toContain('AI khác có thể vẫn đang lỗi')
  })

  it('(b)(f) hết rồi mà chưa ai dùng lại: không nhắc, không khoe hồi phục, quá 7 ngày thì đóng im', () => {
    const { mails, incident } = simulateAll(allDown(0, 60), 8 * DAY)
    expect(types(mails)).toEqual(['start'])
    expect(incident.isOpen).toBe(false)
  })

  it('(a) mọi AI hỏng nhiều ngày: có thư và còn nhắc', () => {
    expect(types(simulateAll(allDown(0, 3 * DAY), 3 * DAY).mails)).toEqual([
      'start',
      'reminder',
      'reminder',
    ])
  })

  it.each([20, 60, 130, 500])(
    '(d) chập chờn, yên %i phút mỗi lần: tối đa 8 thư trong 24 giờ',
    (up) => {
      for (const down of [20, 60, 200]) {
        const calls: AnyCall[] = []
        for (let m = 0; m < 3 * DAY; m += 5)
          for (const p of ['anthropic', 'groq'] as const)
            calls.push([m, p, m % (down + up) >= down ? 'ok' : 'error'])
        const count = busiestDay(simulateAll(calls, 3 * DAY).mails)
        expect(count).toBeGreaterThan(0)
        expect(count).toBeLessThanOrEqual(8)
      }
    },
  )
})

describe('ngân sách và bản sao lưu', () => {
  it('chạm ngưỡng là vượt; không đặt ngưỡng là tắt loại cảnh báo này', () => {
    expect(assessBudget(5, 5)).toEqual(bad('over_budget'))
    expect(assessBudget(4.99, 5)).toEqual({ state: 'ok' })
    expect(assessBudget(99, null)).toEqual({ state: 'disabled' })
  })

  type Probe = Parameters<typeof assessBackup>[0]['probe']
  const backup = (probe: Probe) =>
    assessBackup({ probe, maxAgeHours: 36, previous: undefined, now: NOW })
  const FAILED: Probe = { kind: 'error' }
  const fresh = (m: number): Probe => ({ kind: 'listed', newest: later(m) })
  const old = (): Probe => ({ kind: 'listed', newest: ago(3 * DAY) })
  /** Cứ 55 phút hỏi R2 một lần như thật; trả về thư đã gửi kèm lý do. */
  function simulateBackup(probe: (minute: number) => Probe, minutes: number) {
    let incident: Incident | undefined
    const mails: string[] = []
    for (let m = 0; m <= minutes; m += 55) {
      const now = later(m)
      const assessment = assessBackup({
        probe: probe(m),
        maxAgeHours: 36,
        previous: incident,
        now,
      })
      incident = nextIncident('backup', incident, assessment, now)
      const notice = dueNotice(incident)
      if (!notice) continue
      mails.push(`${m}:${notice.type}:${incident.reason}`)
      incident = markNotified(notice, now)
    }
    return mails
  }

  it('quá 36 giờ là cũ, đúng 36 giờ thì chưa; bucket rỗng là sự cố', () => {
    expect(backup({ kind: 'listed', newest: ago(36 * 60) })).toEqual({ state: 'ok' })
    expect(backup({ kind: 'listed', newest: ago(36 * 60 + 1) })).toEqual(bad('stale'))
    expect(backup({ kind: 'listed', newest: null })).toEqual(bad('none'))
  })

  it('thiếu cấu hình → báo "không kiểm được", không im lặng', () => {
    expect(backup({ kind: 'missing_config' })).toEqual(bad('uncheckable_config'))
    expect(REASON_TEXT.uncheckable_config.problem).toContain('KHÔNG KIỂM ĐƯỢC')
  })

  it.each<[string, (m: number) => Probe, string[]]>([
    ['bản sao đang tốt', fresh, []],
    ['bản sao đã cũ', old, ['0:start:stale']],
    ['không có bản nào', () => ({ kind: 'listed', newest: null }), ['0:start:none']],
    [
      'vừa điền cấu hình xong',
      (m) => (m < 600 ? { kind: 'missing_config' } : old()),
      ['0:start:uncheckable_config', '660:start:stale'],
    ],
  ])('(c) R2 lỗi đúng một lượt khi %s: không có thư nói về lượt đó', (_name, normal, mails) => {
    expect(simulateBackup((m) => (m === 605 ? FAILED : normal(m)), 1200)).toEqual(mails)
  })

  it('(c) lần kiểm đầu tiên lỗi thì chờ lượt sau; máy chủ nghỉ lâu rồi chạy lại cũng vậy', () => {
    expect(simulateBackup((m) => (m === 0 ? FAILED : fresh(m)), 600)).toEqual([])
    const previous = nextIncident('backup', undefined, { state: 'ok' }, ago(600))
    expect(assessBackup({ probe: FAILED, maxAgeHours: 36, previous, now: NOW }).state).toBe(
      'unknown',
    )
  })

  it('(e) R2 vẫn hỏng thì mỗi lượt kiểm là một lượt lỗi mới, giờ lỗi cuối theo kịp', () => {
    const opened = nextIncident('backup', undefined, bad('uncheckable_error'), ago(55))
    expect(assessBackup({ probe: FAILED, maxAgeHours: 36, previous: opened, now: NOW })).toEqual(
      bad('uncheckable_error'),
    )
  })

  it.each<[string, (m: number) => Probe, string[]]>([
    ['từ đầu', () => FAILED, ['55:start:uncheckable_error', '1540:reminder:uncheckable_error']],
    [
      'khi bản sao đang tốt',
      (m) => (m < 600 ? fresh(m) : FAILED),
      ['715:start:uncheckable_error', '2200:reminder:uncheckable_error'],
    ],
    [
      'khi bản sao đã cũ',
      (m) => (m < 600 ? old() : FAILED),
      ['0:start:stale', '715:start:uncheckable_error', '2200:reminder:uncheckable_error'],
    ],
  ])(
    '(a) R2 hỏng hẳn %s: báo khi quá 2 giờ không đọc được, còn hỏng còn nhắc',
    (_name, probe, mails) => {
      expect(simulateBackup(probe, 2300)).toEqual(mails)
    },
  )
})

describe('vòng đời sự cố và thư', () => {
  /** Chạy một dãy lượt kiểm; mỗi lượt gửi thư được hay không tuỳ `mailOk`. */
  function play(steps: [atMinute: number, a: Assessment, mailOk?: boolean][]) {
    let incident: Incident | undefined
    const mails: string[] = []
    for (const [at, assessment, mailOk = true] of steps) {
      const now = later(at)
      incident = nextIncident('primary_ai', incident, assessment, now)
      const notice = dueNotice(incident)
      if (notice && mailOk) {
        mails.push(`${at}:${notice.type}`)
        incident = markNotified(notice, now)
      }
    }
    return { mails, incident: incident! }
  }
  const OK: Assessment = { state: 'ok' }
  const UNKNOWN: Assessment = { state: 'unknown' }
  const KEY = bad('key')

  it('bắt đầu một thư, nhắc mỗi 24 giờ, hồi phục một thư', () => {
    const { mails } = play([
      [0, KEY],
      [5, KEY],
      [1439, KEY],
      [1440, KEY],
      [1445, KEY],
      [1450, OK],
      [1474, OK],
      [1475, OK],
      [1480, OK],
    ])
    expect(mails).toEqual(['0:start', '1440:reminder', '1475:resolved'])
  })

  it('chưa có bằng chứng mới thì sự cố vẫn mở nhưng không nhắc; có lỗi mới thì nhắc', () => {
    const { mails, incident } = play([
      [0, KEY],
      [600, UNKNOWN],
      [1500, UNKNOWN],
      [1505, bad('key', { at: later(5) })],
      [1600, KEY],
    ])
    expect(mails).toEqual(['0:start', '1600:reminder'])
    expect(incident.isOpen).toBe(true)
  })

  it('chập chờn trong thời gian giữ không sinh thư', () => {
    const steps: [number, Assessment][] = []
    for (let m = 0; m < 600; m += 5) steps.push([m, m % 20 === 0 ? KEY : OK])
    expect(play(steps).mails).toEqual(['0:start'])
  })

  /** Lặp trong `days` ngày: một lượt kiểm xấu rồi tốt suốt `quiet` phút. */
  const flap = (quiet: number, days: number) => {
    const steps: [number, Assessment][] = []
    for (let m = 0; m < days * 1440; m += 5) steps.push([m, m % (quiet + 5) === 0 ? KEY : OK])
    return play(steps).mails
  }

  it('chập chờn chu kỳ dài hơn thời gian giữ: không thành bão thư', () => {
    expect(flap(35, 1)).toEqual(['0:start', '30:resolved', '40:start'])
    for (const quiet of [35, 60, 130, 300, 500, 900, 1440, 2000])
      expect(busiestDay(flap(quiet, 6))).toBeLessThanOrEqual(7)
    // Sau vài lần tái phát thì mỗi ngày chỉ còn tối đa hai thư.
    const late = flap(500, 12).filter((m) => Number(m.split(':')[0]) > 3 * 1440)
    expect(busiestDay(late)).toBeLessThanOrEqual(2)
  })

  it('tái phát từ lần thứ tư trở đi vẫn phải yên đủ 24 giờ mới đóng', () => {
    const close: [number, Assessment][] = []
    const wait = [30, 120, 480, 1440, 1440, 1440, 1440]
    let at = 0
    const expected: string[] = []
    for (const hold of wait) {
      close.push([at, KEY], [at + hold - 5, OK], [at + hold, OK])
      expected.push(`${at + hold}:resolved`)
      at += hold + 60
    }
    expect(play(close).mails.filter((m) => m.endsWith('resolved'))).toEqual(expected)
  })

  it('nhóm khác có lượt lỗi cũ hơn thì giờ lỗi cuối không lùi lại', () => {
    const { incident, mails } = play([
      [100, KEY],
      [105, bad('credit', { at: later(80) })],
      [115, OK],
      [130, OK],
    ])
    expect(incident.lastBadAt).toEqual(later(100))
    expect(mails).toEqual(['100:start', '130:resolved'])
  })

  it('yên đủ 24 giờ sau hồi phục thì lần sau lại tính từ đầu', () => {
    const { mails } = play([
      [0, KEY],
      [30, OK],
      [30 + 1440, KEY],
      [60 + 1440, OK],
    ])
    expect(mails).toEqual(['0:start', '30:resolved', '1470:start', '1500:resolved'])
  })

  it('đang chờ đủ yên thì không gửi "vẫn còn sự cố"', () => {
    const { mails } = play([
      [0, KEY],
      [1420, KEY],
      [1440, OK],
      [1445, OK],
      [1450, KEY],
    ])
    expect(mails).toEqual(['0:start', '1450:reminder'])
  })

  it('tắt loại cảnh báo: đóng ngay, không thư, không nhắc; bật lại vẫn báo được', () => {
    const { mails, incident } = play([
      [0, bad('over_budget')],
      [5, { state: 'disabled' }],
      [1500, { state: 'disabled' }],
    ])
    expect(mails).toEqual(['0:start'])
    expect(incident.isOpen).toBe(false)
    expect(
      play([
        [0, bad('over_budget')],
        [5, { state: 'disabled' }],
        [60, bad('over_budget')],
      ]).mails,
    ).toEqual(['0:start', '60:start'])
  })

  it('lượt lỗi cũ trước lần đóng không mở lại sự cố', () => {
    const { mails, incident } = play([
      [0, KEY],
      [40, OK],
      [45, bad('high_error_rate', { at: later(20) })],
    ])
    expect(mails).toEqual(['0:start', '40:resolved'])
    expect(incident.isOpen).toBe(false)
  })

  it('đang chờ đủ yên thì không gửi thư đầu hay thư đổi lý do', () => {
    expect(
      play([
        [0, KEY, false],
        [10, OK],
        [40, OK],
      ]).mails,
    ).toEqual(['40:resolved'])
    const settling = nextIncident(
      'primary_ai',
      { ...play([[0, KEY]]).incident, reason: 'credit', lastBadAt: later(90) },
      OK,
      later(95),
    )
    expect(dueNotice(settling)).toBeNull()
    expect(dueNotice({ ...settling, lastGoodAt: null })?.type).toBe('start')
  })

  it('đổi lý do liên tục: nhiều nhất 3 thư giữa hai lần nhắc; thư nhắc cho báo lại', () => {
    const reasons = ['key', 'credit', 'all_failing', 'no_provider', 'missing_key'] as const
    const steps: [number, Assessment][] = []
    for (let m = 0; m < 1700; m += 5) steps.push([m, bad(reasons[Math.floor(m / 60) % 5]!)])
    expect(play(steps).mails).toEqual([
      '0:start',
      '60:start',
      '120:start',
      '1560:reminder',
      '1620:start',
      '1680:start',
    ])
  })

  it('lý do đổi qua đổi lại: mỗi lý do chỉ báo một lần giữa hai thư nhắc', () => {
    const steps: [number, Assessment][] = []
    for (let m = 0; m < 1440; m += 5) steps.push([m, Math.floor(m / 60) % 2 ? bad('credit') : KEY])
    expect(play(steps).mails).toEqual(['0:start', '60:start'])
  })

  it('gửi hỏng thì lượt sau gửi lại, kể cả thư hồi phục', () => {
    const { mails } = play([
      [0, KEY, false],
      [10, KEY],
      [45, OK, false],
      [50, OK],
    ])
    expect(mails).toEqual(['10:start', '50:resolved'])
  })

  it('xảy ra rồi hết trong lúc thư hỏng: vẫn có một thư kể lại', () => {
    const { mails } = play([
      [0, KEY, false],
      [40, OK, false],
      [60, OK],
    ])
    expect(mails).toEqual(['60:resolved'])
  })

  it('tái phát sau hồi phục là sự cố mới; tái phát khi thư hồi phục chưa đi thì nối tiếp', () => {
    expect(
      play([
        [0, KEY],
        [40, OK],
        [60, KEY],
      ]).mails,
    ).toEqual(['0:start', '40:resolved', '60:start'])
    const resumed = play([
      [0, KEY],
      [40, OK, false],
      [60, KEY],
    ])
    expect(resumed.mails).toEqual(['0:start'])
    expect(resumed.incident.openedAt).toEqual(later(0))
  })

  it('đổi lý do cần việc khác thì báo lại, không sớm hơn một giờ', () => {
    expect(
      play([
        [0, KEY],
        [30, bad('credit')],
        [60, bad('credit')],
        [65, bad('credit')],
        [130, KEY],
      ]).mails,
    ).toEqual(['0:start', '60:start'])
  })

  it('không mở sự cố khi luôn tốt hoặc chưa biết', () => {
    expect(
      play([
        [0, UNKNOWN],
        [5, OK],
      ]).mails,
    ).toEqual([])
  })
})

describe('nội dung thư', () => {
  const incident = (reason: IncidentReason): Incident => ({
    ...nextIncident('primary_ai', undefined, bad(reason), NOW),
  })

  it('mọi lý do đều có vấn đề + việc cần làm, giờ Việt Nam và đường dẫn /admin', () => {
    for (const reason of Object.keys(REASON_TEXT) as IncidentReason[]) {
      const { subject, text } = composeMail(
        [{ type: 'start', incident: incident(reason) }],
        'https://vd.test/admin',
      )
      expect(subject).toBe('[DHCB] SỰ CỐ: AI chính (Claude)')
      expect(text).toContain(REASON_TEXT[reason].problem)
      expect(text).toContain(REASON_TEXT[reason].action)
      expect(text).toContain('17:00')
      expect(text).toContain('https://vd.test/admin')
      // Không có số liệu nào cho biết AI dự phòng đang trả lời được.
      expect(text).not.toContain('đang được trả lời')
    }
  })

  it('nêu mọi nhóm đang hỏng; thiếu khoá thì hỏng tất cả nên không kê', () => {
    const at = { ...incident('high_error_rate'), tiers: ['fast', 'offers'] as Tier[] }
    expect(describeIncident(at).problem).toMatch(/trò chuyện.*; mục Ưu đãi/)
    expect(describeIncident({ ...at, reason: 'missing_key' }).problem).not.toContain('Nơi bị lỗi')
  })

  it('thư hồi phục của loại khác không nói về nhóm model', () => {
    const text = (kind: Incident['kind']) =>
      composeMail([{ type: 'resolved', incident: { ...incident('key'), kind } }], 'x').text
    expect(text('all_ai')).toContain('Ít nhất một AI đã chạy lại được.')
    expect(text('backup')).toContain('Lần kiểm gần nhất đã đạt.')
  })

  it('nhiều sự cố cùng lượt gộp một thư', () => {
    const notices = INCIDENT_KINDS.map((kind) => ({
      type: 'start' as const,
      incident: { ...incident('key'), kind },
    }))
    expect(composeMail(notices, 'x').subject).toBe('[DHCB] 4 thông báo vận hành')
  })
})
