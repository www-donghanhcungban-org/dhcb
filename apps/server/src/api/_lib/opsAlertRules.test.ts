import { describe, expect, it } from 'vitest'
import {
  INCIDENT_KINDS,
  REASON_TEXT,
  RECOVERY_HOLD_MS,
  assessAllAi,
  assessBackup,
  assessBudget,
  assessPrimaryAi,
  composeMail,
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
): OutcomeRow {
  return { provider, outcome, bucket: ago(minutesAgo), lastAt: ago(minutesAgo), calls }
}

const primary = (rows: OutcomeRow[], over: Partial<Parameters<typeof assessPrimaryAi>[0]> = {}) =>
  assessPrimaryAi({ configured: true, rows, probe: 'valid', openReason: null, now: NOW, ...over })
const bad = (reason: IncidentReason): Assessment => ({ state: 'bad', reason })

describe('AI chính', () => {
  it('khoá bị từ chối: lời gọi miễn phí thấy ngay, không cần lượt thật', () => {
    expect(primary([], { probe: 'key' })).toEqual(bad('key'))
    expect(primary([row('anthropic', 'ok', 1)], { probe: 'permission' })).toEqual(bad('permission'))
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
    // Lỗi cũ hơn một giờ không tính.
    expect(primary([row('anthropic', 'error', 90, 9), row('anthropic', 'error', 5, 2)]).state).toBe(
      'unknown',
    )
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

describe('mọi AI', () => {
  const all = (rows: OutcomeRow[], configured = ['anthropic', 'groq'] as const) =>
    assessAllAi({ configured: [...configured], rows, now: NOW })

  it('mọi bên đều hỏng ≥ 2 lần sau lượt được gần nhất → xấu', () => {
    const rows = [row('groq', 'ok', 20), row('anthropic', 'key', 4, 2), row('groq', 'error', 3, 2)]
    expect(all(rows)).toEqual(bad('all_failing'))
    expect(all([...rows, row('groq', 'ok', 1)])).toEqual({ state: 'ok' })
  })

  it('một bên chưa hỏng, hoặc mới hỏng một lần → chưa kết luận', () => {
    expect(all([row('anthropic', 'key', 4, 9)]).state).toBe('unknown')
    expect(all([row('anthropic', 'key', 4, 9), row('groq', 'error', 3)]).state).toBe('unknown')
  })

  it('không cấu hình AI nào → xấu', () => {
    expect(assessAllAi({ configured: [], rows: [], now: NOW })).toEqual(bad('no_provider'))
  })
})

describe('ngân sách và bản sao lưu', () => {
  it('chạm ngưỡng là vượt; chưa đặt ngưỡng thì không kết luận', () => {
    expect(assessBudget(5, 5)).toEqual(bad('over_budget'))
    expect(assessBudget(4.99, 5)).toEqual({ state: 'ok' })
    expect(assessBudget(99, null)).toEqual({ state: 'unknown' })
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

  it('thời gian giữ ngắn hơn chu kỳ nhắc', () => {
    expect(RECOVERY_HOLD_MS).toBeLessThan(24 * 60 * MIN)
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
