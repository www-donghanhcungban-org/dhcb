import { useState } from 'react'
import { useAuth } from '../context/useAuth'

/**
 * `key` cho phần trang chứa chữ đang gõ và kết quả của một người. Chỉ đổi khi một TÀI KHOẢN rời đi
 * (đăng xuất, đổi sang người khác); khách đăng nhập thì vẫn là người đang ngồi đó nên giữ nguyên.
 */
export function usePersonKey(): number {
  const { user, isGuest } = useAuth()
  const [person, setPerson] = useState({ id: user?.id, isGuest, key: 0 })
  if (person.id === user?.id) return person.key
  const left = person.id !== undefined && !person.isGuest
  const next = { id: user?.id, isGuest, key: left ? person.key + 1 : person.key }
  setPerson(next)
  return next.key
}
