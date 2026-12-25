import { describe, expect, it } from 'vitest'
import {
  INCIDENT_KINDS,
  REASON_TEXT,
  assessAllAi,
  assessBackup,
  assessBudget,
  assessPrimaryAi,
  composeMail,
  dueNotice,
  markNotified,
  nextIncident,
  withoutSettledFailures,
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
const smart = (outcome: OutcomeRow['outcome'], minutesAgo: number, calls = 1) =>
  row('anthropic', outcome, minutesAgo, calls, 'smart')

const primary = (rows: OutcomeRow[], over: Partial<Parameters<typeof assessPrimaryAi>[0]> = {}) =>
  assessPrimaryAi({ configured: true, rows, probe: 'valid', openReason: null, now: NOW, ...over })
const bad = (reason: IncidentReason): Assessment => ({ state: 'bad', reason })

describe('AI chính', () => {
  it('khoá bị từ chối: lời gọi miễn phí thấy ngay, không cần lượt thật', () => {
    expect(primary([], { probe: 'key' })).toEqual(bad('key'))
    expect(primary([row('anthropic', 'ok', 1)], { probe: 'key' })).toEqual(bad('key'))
    expect(primary([], { probe: 'permission' })).toEqual(bad('permission'))
  })

  it('lời gọi miễn phí trả 403 lẻ trong khi lượt thật vẫn chạy tốt thì không báo', () => {
    expect(primary([row('anthropic', 'ok', 5)], { probe: 'permission' })).toEqual({ state: 'ok' })
    expect(primary([row('anthropic', 'ok', 61)], { probe: 'permission' })).toEqual(
      bad('permission'),
    )
  })

  it('thiếu hẳn khoá cũng là sự cố', () => {
    expect(primary([], { configured: false })).toEqual(bad('missing_key'))
  })

  it('không gọi kiểm được thì dùng lượt thật bị 401', () => {
    expect(primary([row('anthropic', 'key', 3)], { probe: 'unknown' })).toEqual(bad('key'))
  })

  it.each(['credit', 'permission'] as const)(
    '%s: khoá vẫn hợp lệ với lời gọi miễn phí nhưng lượt thật bị từ chối → xấu',
    (reason) => {
      expect(primary([row('anthropic', reason, 3)])).toEqual(bad(reason))
      // Có lượt thật chạy được SAU đó mới hết.
      expect(primary([row('anthropic', reason, 3), row('anthropic', 'ok', 1)])).toEqual({
        state: 'ok',
      })
    },
  )

  it('AI dự phòng chạy tốt không che được AI chính bị từ chối', () => {
    expect(primary([row('anthropic', 'credit', 5), row('groq', 'ok', 1, 50)])).toEqual(
      bad('credit'),
    )
  })

  it('tỉ lệ lỗi cao phải đủ lượt VÀ kéo dài', () => {
    const errors = [row('anthropic', 'error', 30, 3), row('anthropic', 'error', 5, 3)]
    expect(primary([...errors, row('anthropic', 'ok', 1, 6)])).toEqual(bad('high_error_rate'))
    expect(primary([...errors, row('anthropic', 'ok', 1, 7)])).toEqual({ state: 'ok' })
    // Một đợt lỗi chớp nhoáng, dù nhiều lượt.
    expect(primary([row('anthropic', 'error', 5, 40), row('anthropic', 'ok', 1)])).toEqual({
      state: 'ok',
    })
    // Quá ít lượt.
    expect(primary([row('anthropic', 'error', 30), row('anthropic', 'error', 5)])).toEqual({
      state: 'unknown',
    })
    // Có lượt được ở giữa thì lỗi trước đó không cộng dồn.
    expect(
      primary([
        row('anthropic', 'error', 90, 9),
        row('anthropic', 'ok', 80),
        row('anthropic', 'error', 5, 2),
      ]).state,
    ).toBe('unknown')
  })

  it('chuỗi hỏng liền không lượt nào được: báo dù lưu lượng thấp hoặc đến theo buổi ngắn', () => {
    // Bốn lượt mỗi giờ.
    const slow = [80, 65, 50, 35, 20].map((m) => row('anthropic', 'error', m))
    expect(primary(slow, { probe: 'unknown' })).toEqual(bad('high_error_rate'))
    expect(primary(slow.slice(1)).state).toBe('unknown')
    // Hai buổi học ngắn cách nhau 90 phút.
    expect(primary([row('anthropic', 'error', 92, 6), row('anthropic', 'error', 2, 6)])).toEqual(
      bad('high_error_rate'),
    )
    // Một buổi duy nhất thì chưa đủ kéo dài.
    expect(primary([row('anthropic', 'error', 10, 6), row('anthropic', 'error', 2, 6)]).state).toBe(
      'unknown',
    )
    // Rất thưa: mỗi ngày một lượt.
    const daily = [0, 1, 2, 3, 4].map((d) => row('anthropic', 'error', d * 1440 + 1))
    expect(primary(daily)).toEqual(bad('high_error_rate'))
  })

  it('một bậc model hỏng hẳn không bị bậc kia chạy tốt che mất', () => {
    const rows = [
      row('anthropic', 'ok', 40, 80),
      row('anthropic', 'ok', 1, 80),
      smart('error', 40, 20),
      smart('error', 1, 20),
    ]
    expect(primary(rows)).toEqual(bad('high_error_rate'))
    // Lưu lượng thấp cũng vậy, và thiếu quyền dùng đúng một model cũng vậy.
    expect(
      primary([row('anthropic', 'ok', 1), ...[95, 70, 50, 30, 10].map((m) => smart('error', m))]),
    ).toEqual(bad('high_error_rate'))
    expect(primary([smart('permission', 9), row('anthropic', 'ok', 1, 50)])).toEqual(
      bad('permission'),
    )
    // Hết số dư là của cả tài khoản: bậc nào chạy được cũng chứng minh đã hết.
    expect(primary([smart('credit', 9), row('anthropic', 'ok', 1)])).toEqual({ state: 'ok' })
  })

  it('bậc hỏng chưa có lượt nào được thì bậc kia chạy tốt không phải là hồi phục', () => {
    const rows = [row('anthropic', 'ok', 1, 9), smart('error', 200, 3)]
    expect(primary(rows, { openReason: 'high_error_rate' })).toEqual({ state: 'unknown' })
    expect(primary([...rows, smart('ok', 2)], { openReason: 'high_error_rate' })).toEqual({
      state: 'ok',
    })
    expect(primary(rows)).toEqual({ state: 'ok' })
  })

  it('lỗi mạng/quá tải đã yên 2 giờ và khoá gọi được thì hết; lỗi cấu hình thì phải có lượt được', () => {
    const outage = (outcome: OutcomeRow['outcome'], end: number) => [
      row('anthropic', outcome, end + 40, 5),
      row('anthropic', outcome, end, 5),
    ]
    const open = { openReason: 'high_error_rate' as const }
    expect(primary(outage('transient', 119), open)).toEqual(bad('high_error_rate'))
    expect(primary(outage('transient', 120), open)).toEqual({ state: 'ok' })
    expect(primary(outage('transient', 120), { ...open, probe: 'unknown' })).toEqual(
      bad('high_error_rate'),
    )
    expect(primary(outage('error', 600), open)).toEqual(bad('high_error_rate'))
  })

  it('không có lượt nào → chưa biết, KHÔNG phải hồi phục', () => {
    expect(primary([])).toEqual({ state: 'unknown' })
    expect(primary([], { openReason: 'credit' })).toEqual({ state: 'unknown' })
  })

  it('đã thay khoá: lời gọi miễn phí xác nhận được thì hồi phục dù chưa có lượt thật', () => {
    const rows = [row('anthropic', 'key', 10, 20)]
    expect(primary(rows, { openReason: 'key' })).toEqual({ state: 'ok' })
    expect(primary([], { openReason: 'missing_key' })).toEqual({ state: 'ok' })
  })
})

describe('lượt hỏng đã khép lại', () => {
  const closed = {
    ...nextIncident('primary_ai', undefined, bad('high_error_rate'), ago(300)),
    isOpen: false,
    resolvedAt: ago(60),
  }

  it('lượt hỏng trước lần đóng không mở lại sự cố, trừ khi nhóm đó lại hỏng mà chưa hề chạy được', () => {
    const old = [row('anthropic', 'transient', 240, 5), row('anthropic', 'key', 240)]
    expect(withoutSettledFailures(old, closed)).toEqual([])
    expect(withoutSettledFailures(old, undefined)).toEqual(old)
    const again = [...old, smart('transient', 200), row('anthropic', 'transient', 5)]
    expect(withoutSettledFailures(again, closed)).toEqual([old[0], again[3]])
  })

  it('AI chính hết giờ 100% suốt 8 ngày, 3 giờ mới có một buổi: không bị coi là đã hồi phục', () => {
    let incident: Incident | undefined
    const mails: string[] = []
    const rows: OutcomeRow[] = []
    for (let m = 0; m < 8 * 1440; m += 5) {
      const now = later(m)
      if (m % 180 === 0) rows.push(row('anthropic', 'transient', -m, 6, 'smart'))
      const assessment = primary(withoutSettledFailures(rows, incident), {
        openReason: incident?.isOpen ? incident.reason : null,
        now,
      })
      incident = nextIncident('primary_ai', incident, assessment, now)
      const notice = dueNotice(incident, now)
      if (!notice) continue
      mails.push(`${Math.floor(m / 1440)}:${notice.type}`)
      incident = markNotified(notice, now)
    }
    expect(incident?.isOpen).toBe(true)
    expect(mails.filter((x) => x.endsWith('resolved')).length).toBeLessThanOrEqual(1)
    expect(mails).toContain('7:reminder')
  })
})

describe('mọi AI', () => {
  const all = (rows: OutcomeRow[], configured = ['anthropic', 'groq'] as const) =>
    assessAllAi({ configured: [...configured], rows, probe: 'valid', openReason: null, now: NOW })

  it('mọi bên đều hỏng ≥ 2 lần sau lượt được gần nhất → xấu', () => {
    const rows = [
      row('groq', 'ok', 20),
      row('anthropic', 'key', 4, 2),
      row('groq', 'error', 14),
      row('groq', 'error', 3),
    ]
    expect(all(rows)).toEqual(bad('all_failing'))
    expect(all([...rows, row('groq', 'ok', 1)])).toEqual({ state: 'ok' })
  })

  it('một bên chưa hỏng, hoặc mới hỏng một lần → chưa kết luận', () => {
    expect(all([row('anthropic', 'key', 4, 9)]).state).toBe('unknown')
    expect(all([row('anthropic', 'key', 4, 9), row('groq', 'error', 3)]).state).toBe('unknown')
  })

  it('hỏng chớp nhoáng (bấm lại vài lần lúc rớt mạng) không phải là toàn bộ AI hỏng', () => {
    const blip = [row('anthropic', 'transient', 5, 4), row('groq', 'error', 5, 4)]
    expect(all(blip)).toEqual({ state: 'unknown' })
    // Bên chính hết số dư, bên dự phòng chỉ nghẽn vài phút: vẫn chưa phải.
    expect(
      all([row('anthropic', 'credit', 60, 9), row('groq', 'error', 9, 5), row('groq', 'error', 5)]),
    ).toEqual({ state: 'unknown' })
    // Mọi bên bị từ chối vì khoá/số dư thì không cần chờ kéo dài.
    expect(all([row('anthropic', 'credit', 5, 2), row('groq', 'key', 5, 2)])).toEqual(
      bad('all_failing'),
    )
  })

  it('rớt mạng kéo dài rồi yên, khoá gọi được trở lại → cho đóng dù chưa ai dùng', () => {
    const outage = (end: number) =>
      (['anthropic', 'groq'] as const).flatMap((p) => [
        row(p, p === 'groq' ? 'error' : 'transient', end + 15),
        row(p, p === 'groq' ? 'error' : 'transient', end),
      ])
    expect(all(outage(30))).toEqual(bad('all_failing'))
    expect(all(outage(121))).toEqual({ state: 'ok' })
  })

  it('không cấu hình AI nào → xấu; điền khoá lại và gọi được → hết', () => {
    const none = { rows: [], probe: 'unknown' as const, openReason: null, now: NOW }
    expect(assessAllAi({ ...none, configured: [] })).toEqual(bad('no_provider'))
    expect(
      assessAllAi({
        ...none,
        configured: ['anthropic'],
        probe: 'valid',
        openReason: 'no_provider',
      }),
    ).toEqual({ state: 'ok' })
  })
})

describe('ngân sách và bản sao lưu', () => {
  it('chạm ngưỡng là vượt; không đặt ngưỡng là tắt loại cảnh báo này', () => {
    expect(assessBudget(5, 5)).toEqual(bad('over_budget'))
    expect(assessBudget(4.99, 5)).toEqual({ state: 'ok' })
    expect(assessBudget(99, null)).toEqual({ state: 'disabled' })
  })

  const backup = (
    probe: Parameters<typeof assessBackup>[0]['probe'],
    lastGoodAt: Date | null = null,
  ) => assessBackup({ probe, maxAgeHours: 36, lastGoodAt, now: NOW })

  it('quá 36 giờ là cũ, đúng 36 giờ thì chưa; bucket rỗng là sự cố', () => {
    expect(backup({ kind: 'listed', newest: ago(36 * 60) })).toEqual({ state: 'ok' })
    expect(backup({ kind: 'listed', newest: ago(36 * 60 + 1) })).toEqual(bad('stale'))
    expect(backup({ kind: 'listed', newest: null })).toEqual(bad('none'))
  })

  it('thiếu cấu hình → báo "không kiểm được", không im lặng', () => {
    expect(backup({ kind: 'missing_config' }, ago(5))).toEqual(bad('uncheckable_config'))
    expect(REASON_TEXT.uncheckable_config.problem).toContain('KHÔNG KIỂM ĐƯỢC')
  })

  it('R2 lỗi: bỏ qua khi vừa kiểm tốt, kéo dài thì báo', () => {
    expect(backup({ kind: 'error' }, ago(60))).toEqual({ state: 'unknown' })
    expect(backup({ kind: 'error' }, ago(180))).toEqual(bad('uncheckable_error'))
    expect(backup({ kind: 'error' })).toEqual(bad('uncheckable_error'))
  })
})

describe('vòng đời sự cố và thư', () => {
  /** Chạy một dãy lượt kiểm; mỗi lượt gửi thư được hay không tuỳ `mailOk`. */
  function play(steps: [atMinute: number, a: Assessment, mailOk?: boolean][]) {
    let incident: Incident | undefined
    const mails: string[] = []
    for (const [at, assessment, mailOk = true] of steps) {
      const now = later(at)
      incident = nextIncident('primary_ai', incident, assessment, now)
      const notice = dueNotice(incident, now)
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

  it('chưa biết thì sự cố vẫn mở và vẫn nhắc', () => {
    const { mails, incident } = play([
      [0, KEY],
      [600, UNKNOWN],
      [1500, UNKNOWN],
    ])
    expect(mails).toEqual(['0:start', '1500:reminder'])
    expect(incident.isOpen).toBe(true)
  })

  it('chập chờn trong thời gian giữ không sinh thư', () => {
    const steps: [number, Assessment][] = []
    for (let m = 0; m < 600; m += 5) steps.push([m, m % 20 === 0 ? KEY : OK])
    expect(play(steps).mails).toEqual(['0:start'])
  })

  /** Số thư trong khoảng 24 giờ nhiều thư nhất. */
  const busiestDay = (mails: string[]) => {
    const at = mails.map((m) => Number(m.split(':')[0]))
    return Math.max(...at.map((t) => at.filter((x) => x >= t && x < t + 1440).length))
  }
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
        [130, bad('high_error_rate')],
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
    }
  })

  it('nhiều sự cố cùng lượt gộp một thư', () => {
    const notices = INCIDENT_KINDS.map((kind) => ({
      type: 'start' as const,
      incident: { ...incident('key'), kind },
    }))
    expect(composeMail(notices, 'x').subject).toBe('[DHCB] 4 thông báo vận hành')
  })
})
