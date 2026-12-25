import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SignOutNotice } from './SignOutNotice'
import { confirmSignOut, logout } from './signOut'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

describe('SignOutNotice', () => {
  let root: Root
  const box = document.createElement('div')
  const reply = vi.fn<() => Promise<Response>>()
  beforeEach(async () => {
    vi.stubGlobal('fetch', reply)
    root = createRoot(box)
    await act(async () => root.render(<SignOutNotice lang="vi" />))
  })
  afterEach(async () => {
    reply.mockResolvedValue(new Response('{"ok":true}'))
    await act(() => confirmSignOut())
    act(() => root.unmount())
    vi.unstubAllGlobals()
  })

  it('chỉ hiện khi máy chủ chưa xác nhận; gửi lại được, xong thì mất', async () => {
    let fail = () => {}
    reply.mockReturnValueOnce(new Promise((_, reject) => (fail = () => reject(new TypeError()))))
    let done!: Promise<void>
    act(() => void (done = logout()))
    expect(box.textContent).toBe('') // đang gửi lượt đầu: chưa có gì để báo
    fail()
    await act(() => done)
    expect(box.querySelector('[role="status"]')?.textContent).toContain('chưa xác nhận')

    const button = box.querySelector('button')!
    let succeed: (response: Response) => void = () => {}
    reply.mockReturnValueOnce(new Promise((resolve) => (succeed = resolve)))
    act(() => button.click())
    expect(button.textContent).toBe('Đang gửi…')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    act(() => button.click())
    expect(reply).toHaveBeenCalledTimes(2)
    await act(async () => succeed(new Response('{"ok":true}')))
    expect(box.textContent).toBe('')
  })

  it('bản tiếng Anh', async () => {
    reply.mockRejectedValueOnce(new TypeError())
    await act(async () => root.render(<SignOutNotice lang="en" />))
    await act(() => logout())
    expect(box.textContent).toContain('has not confirmed your sign-out')
  })
})
