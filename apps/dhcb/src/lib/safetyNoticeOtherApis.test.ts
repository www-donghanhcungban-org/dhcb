// Mọi lớp gọi API có thể nhận thẻ số hỗ trợ đều đẩy nó vào hộp chung, cả khi phản hồi là lỗi.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { dismissSafetyNotice, getSafetyNotice } from './safetyNotice'
import { synthesizeGoalCanvas } from './actionCanvasApi'
import { requestCodeFeedback } from './programmingFeedback'
import { createDebateSessionApi, submitDebateTurnApi } from './debateArenaApi'

const safety = buildSafetyNotice('concern', 'self_harm')
const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  )

beforeEach(() => dismissSafetyNotice())
afterEach(() => vi.unstubAllGlobals())

describe('thẻ số hỗ trợ từ các API ngoài /api/agent', () => {
  it.each([
    ['bảng kế hoạch', () => synthesizeGoalCanvas('mục tiêu')],
    ['góp ý mã', () => requestCodeFeedback({ kind: 'review', lessonId: 'p1-u4-l1', code: 'x' })],
    ['tranh biện', () => submitDebateTurnApi({ sessionId: 's', content: 'x' }).catch(() => null)],
  ])('%s: thẻ hiện ở phản hồi 200, 422 và 429; không có thẻ thì thôi', async (_name, call) => {
    for (const status of [200, 422, 429]) {
      dismissSafetyNotice()
      respond(status, { error: 'x', message: 'x', safety })
      await call()
      expect(getSafetyNotice(), `mã ${status}`).toEqual(safety)
    }
    dismissSafetyNotice()
    respond(429, { error: 'x', safety: { level: 'lạ' } })
    await call()
    expect(getSafetyNotice()).toBeNull()
  })

  it('tạo phiên tranh biện cũng đọc thẻ', async () => {
    respond(200, { session: {}, safety })
    await createDebateSessionApi({} as never)
    expect(getSafetyNotice()).toEqual(safety)
  })

  it('tranh biện: hết lượt và AI bận báo đúng lời máy chủ, lỗi máy chủ thì không lộ câu kỹ thuật', async () => {
    const send = () => submitDebateTurnApi({ sessionId: 's', content: 'x' })
    respond(429, { error: 'Hết lượt' })
    await expect(send()).rejects.toThrow('Hết lượt')
    respond(500, { error: 'Internal server error' })
    await expect(send()).rejects.toThrow('Lỗi gửi lượt tranh biện: 500')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(send()).rejects.toThrow(/Kiểm tra kết nối/)
  })
})
