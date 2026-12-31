import { afterEach, expect, it, vi } from 'vitest'
import { base64ToBytes } from './base64'

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([0, 1, 2, 255, 4095, 65537, 262144])('giải mã đúng vùng nhớ riêng dài %i byte', (size) => {
  const input = Buffer.alloc(size)
  for (let i = 0; i < size; i++) input[i] = i % 256
  const decoded = base64ToBytes(input.toString('base64'))
  expect(decoded.byteOffset).toBe(0)
  expect(decoded.buffer.byteLength).toBe(size)
  expect(Buffer.from(decoded.buffer).equals(input)).toBe(true)
})

it.each(['YQ!A', 'A', 'YQ==a', 'a-_b'])('từ chối base64 sai %s', (value) => {
  expect(() => base64ToBytes(value)).toThrow()
})

it('giữ cách giải mã khi không có Buffer', () => {
  vi.stubGlobal('Buffer', undefined)
  expect([...base64ToBytes('AID/')]).toEqual([0, 128, 255])
})
