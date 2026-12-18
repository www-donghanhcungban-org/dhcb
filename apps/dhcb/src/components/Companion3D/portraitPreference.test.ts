import { afterEach, expect, it, vi } from 'vitest'
import { readPreference, writePreference } from './portraitPreference'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})
it('gợi ý theo thông tin tự khai, không suy đoán khi thiếu', () => {
  expect(readPreference('a', 'female', true)).toEqual({
    mode: '3d_cyber_avatar',
    portrait: 'Hổ Phách',
  })
  expect(readPreference('b', 'male', false).portrait).toBe('Bạch Kim')
  expect(readPreference('c', undefined, true)).toEqual({ mode: 'minimal', portrait: 'Robot' })
  expect(readPreference('c', 'other', false).portrait).toBe('Robot')
})
it('ưu tiên lựa chọn riêng khi mở lại và tách người dùng chung thiết bị', () => {
  for (const portrait of ['Samurai', 'Lục Diệp', 'Robot'] as const) {
    expect(writePreference('u', { mode: 'live_orb', portrait })).toBe(true)
    expect(readPreference('u', 'female', false)).toEqual({ mode: 'live_orb', portrait })
    expect(readPreference('v', 'female', true).portrait).toBe('Hổ Phách')
  }
})
it('khôi phục mặc định khi dữ liệu hỏng hoặc trình duyệt chặn lưu', () => {
  const get = vi.fn()
  vi.stubGlobal('localStorage', {
    getItem: get,
    setItem: () => {
      throw Error('blocked')
    },
  })
  for (const bad of [
    '{',
    '{"mode":"minimal","portrait":"n/a"}',
    '{"mode":"xxx","portrait":"Khoa"}',
  ]) {
    get.mockReturnValue(bad)
    expect(readPreference('u', 'male', true).portrait).toBe('Bạch Kim')
  }
  expect(writePreference('u', { mode: 'minimal', portrait: 'Bạch Kim' })).toBe(false)
})

it('giữ chế độ đã lưu khi mẫu bán thân bị xoá', () => {
  for (const portrait of ['An', 'Minh', 'Linh', 'Khoa']) {
    localStorage.setItem(
      'dhcb:companion:portrait:v1:u',
      JSON.stringify({ mode: 'minimal', portrait }),
    )
    expect(readPreference('u', undefined, false)).toEqual({ mode: 'minimal', portrait: 'Robot' })
  }
})
