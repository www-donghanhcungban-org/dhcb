import { describe, expect, it, vi } from 'vitest'
import { announceSpeechLimit, SPEECH_LIMIT_EVENT } from './speechLimit'

const res = (body: unknown) => ({ clone: () => ({ json: async () => body }) }) as Response

describe('báo khi giọng đọc hết lượt', () => {
  it('429 vì hết lượt của tài khoản → phát sự kiện kèm lời server', async () => {
    const heard = vi.fn()
    const target = new EventTarget()
    target.addEventListener(SPEECH_LIMIT_EVENT, (e) => heard((e as CustomEvent<string>).detail))
    const message = 'Bạn đã dùng hết lượt hôm nay (365 lượt).'
    expect(await announceSpeechLimit(res({ error: message }), target)).toBe(true)
    expect(heard).toHaveBeenCalledWith(message)
  })

  it.each([{ error: 'Quá nhiều yêu cầu' }, {}, null])(
    '429 khác (%j) → không báo, vẫn thử lại như cũ',
    async (body) => {
      expect(await announceSpeechLimit(res(body), new EventTarget())).toBe(false)
    },
  )
})
