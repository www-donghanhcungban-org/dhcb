import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { CompanionVoiceState } from './CompanionStudios/studioTypes'

// Layout và hai thanh điều hướng là các nhánh React khác nhau. Chỉ studio
// hội thoại đang gắn trên trang mới được cung cấp lệnh cho các nút này.
export type MicAction = {
  state: CompanionVoiceState | 'requesting' | 'call'
  disabled: boolean
  run: () => void
}
let current: MicAction | null = null
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function publish(value: MicAction | null) {
  current = value
  listeners.forEach((fn) => fn())
}
export function useMicAction() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )
}
export function useRegisterMic({ state, disabled, run }: MicAction) {
  const handler = useRef(run)
  useLayoutEffect(() => {
    handler.current = run
  }, [run])
  useLayoutEffect(() => {
    const action = {
      state,
      disabled,
      run: () => {
        if (current === action && !disabled) handler.current()
      },
    }
    publish(action)
    return () => {
      if (current === action) publish(null)
    }
  }, [state, disabled])
}
