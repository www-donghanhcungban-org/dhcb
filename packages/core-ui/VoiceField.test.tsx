import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { VoiceField } from './VoiceField'
import { VoiceContext, type VoiceTarget } from './voiceContext'
function TestControl({ onText }: VoiceTarget) {
  return (
    <button type="button" onClick={() => onText('đã chèn')}>
      Chèn
    </button>
  )
}
it('đúng ô, đúng phòng, không gửi form hoặc kích hoạt callback gõ tay', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const submit = vi.fn(),
    onText = vi.fn(),
    onTyped = vi.fn()
  const draw = (scope: string, enabled = true, type = 'text') =>
    act(() =>
      root.render(
        <VoiceContext.Provider value={{ enabled: () => enabled, Control: TestControl }}>
          <form onSubmit={submit}>
            <VoiceField
              group="D1"
              scope={scope}
              type={type}
              value=""
              onText={onText}
              onTyped={onTyped}
            />
          </form>
        </VoiceContext.Provider>,
      ),
    )
  const focus = () =>
    act(() => {
      host.querySelector('input')!.blur()
      host.querySelector('input')!.focus()
    })
  try {
    draw('a', false)
    focus()
    expect(host.querySelector('button')).toBeNull()
    draw('a', true, 'password')
    focus()
    expect(host.querySelector('button')).toBeNull()
    draw('a')
    focus()
    act(() => host.querySelector('button')!.click())
    expect(onText).toHaveBeenCalledWith('đã chèn')
    expect(onTyped).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
    draw('b')
    expect(host.querySelector('button')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
