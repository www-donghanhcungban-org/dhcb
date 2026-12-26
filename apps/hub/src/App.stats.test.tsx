import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'

vi.mock('@core/ThemeToggle', () => ({ ThemeToggle: () => null }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root
const box = document.createElement('div')
const setFlag = (seconds: number) => {
  document.cookie = `dhcb_signed_out=1; Path=/; Max-Age=${seconds}`
}

/** Mở trang chủ hub; trả về cách gửi cookie của lời hỏi số liệu và thứ tự lời gọi. */
async function open(logout: Response) {
  const calls: [string, RequestInit | undefined][] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push([url, init])
    return url === '/api/auth' ? logout : new Response('{"loggedIn":true,"userName":"Mẹ Lan"}')
  })
  root = createRoot(box)
  await act(async () => root.render(<App />))
  return calls.map(([url, init]) => [url, init?.credentials])
}
afterEach(() => {
  act(() => root.unmount())
  setFlag(-1)
  vi.unstubAllGlobals()
})

it('không có lần đăng xuất dở: hỏi số liệu kèm cookie', async () => {
  expect(await open(new Response())).toEqual([['/api/hub-stats', 'include']])
  expect(box.textContent).toContain('Mẹ Lan')
})

it('đăng xuất chưa được xác nhận: gửi nốt trước, rồi hỏi số liệu không kèm cookie', async () => {
  setFlag(60)
  expect(await open(new Response('{}', { status: 500 }))).toEqual([
    ['/api/auth', 'include'],
    ['/api/hub-stats', 'omit'],
  ])
})
