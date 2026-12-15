import { afterEach, expect, it, vi } from 'vitest'
import { readPreference, writePreference } from './portraitPreference'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})
it('gợi ý theo thông tin tự khai, không suy đoán khi thiếu', () => {
  expect(readPreference('a', 'female', true)).toEqual({ mode: '3d_cyber_avatar', portrait: 'Minh' })
  expect(readPreference('b', 'male', false).portrait).toBe('An')
  expect(readPreference('c', undefined, true)).toEqual({ mode: 'minimal', portrait: 'Robot' })
  expect(readPreference('c', 'other', false).portrait).toBe('Robot')
})
it('ưu tiên lựa chọn riêng khi mở lại và tách người dùng chung thiết bị', () => {
  for (const portrait of ['Khoa', 'Linh', 'Robot'] as const) {
    expect(writePreference('u', { mode: 'live_orb', portrait })).toBe(true)
    expect(readPreference('u', 'female', false)).toEqual({ mode: 'live_orb', portrait })
    expect(readPreference('v', 'female', true).portrait).toBe('Minh')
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
    expect(readPreference('u', 'male', true).portrait).toBe('An')
  }
  expect(writePreference('u', { mode: 'minimal', portrait: 'An' })).toBe(false)
})
