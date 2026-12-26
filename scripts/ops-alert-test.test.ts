import { describe, expect, it, vi } from 'vitest'
import { maskEmail, runAlertTest } from './ops-alert-test'

describe('npm run alert:test', () => {
  const lines: string[] = []
  const print = (line: string) => lines.push(line)

  it('gửi một thư mỗi người nhận, che địa chỉ khi in', async () => {
    lines.length = 0
    const send = vi.fn().mockResolvedValue({ status: 'sent' })
    expect(await runAlertTest(['chu.nha@example.test'], send, false, print)).toBe(0)
    expect(send).toHaveBeenCalledTimes(1)
    expect(lines.join('\n')).not.toContain('chu.nha')
    expect(maskEmail('chu.nha@example.test')).toBe('c***@example.test')
  })

  it('thoát 1 khi không có người nhận hoặc có thư không gửi được', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ status: 'sent' })
      .mockResolvedValueOnce({ status: 'not_configured' })
    expect(await runAlertTest([], send, false, print)).toBe(1)
    expect(await runAlertTest(['a@x.test', 'b@x.test'], send, false, print)).toBe(1)
  })

  it('--dry-run không gửi gì', async () => {
    const send = vi.fn()
    expect(await runAlertTest(['a@x.test'], send, true, print)).toBe(0)
    expect(send).not.toHaveBeenCalled()
  })
})
