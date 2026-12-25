import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import { AuthContext, type AuthContextValue } from '../context/authContext'
import { usePersonKey } from './usePersonKey'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

it('chỉ dựng lại trang khi một tài khoản thật rời đi', () => {
  const box = document.createElement('div')
  const root = createRoot(box)
  const Page = () => <input />
  const Gate = () => <Page key={usePersonKey()} />
  const show = (id: string | null) => {
    const isGuest = id?.startsWith('guest_') === true
    const user = id === null ? null : { id, isGuest }
    act(() =>
      root.render(
        <AuthContext.Provider value={{ user, isGuest } as unknown as AuthContextValue}>
          <Gate />
        </AuthContext.Provider>,
      ),
    )
    return box.querySelector('input')
  }
  const first = show(null)
  const guest = show('guest_1')
  expect(guest).toBe(first)
  const an = show('an')
  expect(an).toBe(guest) // khách đăng nhập: vẫn người đang gõ
  expect(show('an')).toBe(an)
  const binh = show('binh')
  expect(binh).not.toBe(an)
  const left = show('guest_1')
  expect(left).not.toBe(binh)
  const back = show('binh')
  expect(back).toBe(left)
  expect(show('guest_1')).not.toBe(back)
  act(() => root.unmount())
})
