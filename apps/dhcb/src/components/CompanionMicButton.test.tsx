import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useMicAction, useRegisterMic, type MicAction } from './companionMic'
import CompanionMicButton from './CompanionMicButton'

function Toolbar() {
  const action = useMicAction()
  return action && <CompanionMicButton action={action} placement="bottom" />
}
function Studio({ action }: { action: MicAction }) {
  useRegisterMic(action)
  return null
}
it('chỉ mở mic khi nhấn, dùng callback mới nhất và bỏ lệnh cũ khi rời trang', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const run = vi.fn()
  const render = (state: MicAction['state'], disabled = false, fn = run) => {
    act(() =>
      root.render(
        <StrictMode>
          <Toolbar />
          <Studio action={{ state, disabled, run: fn }} />
        </StrictMode>,
      ),
    )
    return host.querySelector('button')!
  }
  try {
    const start = render('idle')
    expect(run).not.toHaveBeenCalled()
    act(() => start.click())
    expect(run).toHaveBeenCalledTimes(1)
    const updated = vi.fn()
    const next = render('idle', false, updated)
    act(() => next.click())
    expect(updated).toHaveBeenCalledTimes(1)
    expect(render('requesting').textContent).toBe('Huỷ')
    const stop = render('recording')
    expect(stop.textContent).toBe('Gửi')
    act(() => stop.click())
    expect(run).toHaveBeenCalledTimes(2)
    expect(render('transcribing').textContent).toBe('Huỷ')
    expect(render('thinking').textContent).toBe('Tắt đọc')
    expect(render('speaking').textContent).toBe('Dừng đọc')
    expect(render('idle', true).disabled).toBe(true)
    act(() =>
      root.render(
        <StrictMode>
          <Toolbar />
        </StrictMode>,
      ),
    )
    expect(host.querySelector('button')).toBeNull()
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
