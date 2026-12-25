import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import OpsAlertSummary, { type OpsAlertStatus } from './OpsAlertSummary'

const FINE: OpsAlertStatus = {
  lastCheckedAt: '2026-12-25T09:58:00Z',
  checkStale: false,
  mailConfigured: true,
  recipientCount: 1,
  open: [],
}
const html = (status: OpsAlertStatus | null) =>
  renderToStaticMarkup(<OpsAlertSummary status={status} />)

describe('OpsAlertSummary', () => {
  it('bình thường: không có sự cố và lần kiểm cuối', () => {
    expect(html(FINE)).toContain('Không có sự cố đang mở')
    expect(html(FINE)).toContain('Lần kiểm cuối')
    expect(html(FINE)).not.toContain('Chưa gửi được thư')
  })

  const incident = {
    kind: 'primary_ai',
    title: 'AI chính (Claude)',
    problem: 'Khoá bị từ chối.',
    action: 'Thay khoá.',
    openedAt: '2026-12-25T09:00:00Z',
    lastBadAt: '2026-12-25T09:55:00Z',
    settling: false,
  }

  it('sự cố đã tốt lại, đang chờ đủ yên: nói rõ để không tưởng là còn hỏng', () => {
    expect(html({ ...FINE, open: [incident] })).not.toContain('Lần kiểm gần nhất đã tốt')
    expect(html({ ...FINE, open: [{ ...incident, settling: true }] })).toContain(
      'Lần kiểm gần nhất đã tốt',
    )
  })

  it('sự cố đang mở: hiện vấn đề và việc cần làm', () => {
    const out = html({ ...FINE, open: [incident] })
    expect(out).toContain('Sự cố đang mở: AI chính (Claude)')
    expect(out).toContain('Thay khoá.')
    expect(out).toContain('Lỗi lần cuối lúc')
    expect(out).toContain(new Date(incident.lastBadAt).toLocaleString('vi-VN'))
    expect(out).not.toContain('Không có sự cố đang mở')
  })

  it.each([null, '2026-12-25T09:29:00Z'])(
    'bộ tự kiểm dừng (lần cuối %s): cảnh báo, không nói "không có sự cố"',
    (lastCheckedAt) => {
      const out = html({ ...FINE, lastCheckedAt, checkStale: true })
      expect(out).toContain('Bộ tự kiểm không chạy')
      expect(out).not.toContain('Không có sự cố đang mở')
    },
  )

  it('không gửi được thư thì nói rõ vì sao; máy chủ không đọc được cũng nói', () => {
    expect(html({ ...FINE, recipientCount: 0 })).toContain('OPS_ALERT_EMAIL')
    expect(html({ ...FINE, mailConfigured: false })).toContain('SMTP')
    expect(html(null)).toContain('Không đọc được')
  })
})
