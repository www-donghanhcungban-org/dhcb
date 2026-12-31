import { useLayoutEffect, useRef, useState, useId } from 'react'
import { createPortal } from 'react-dom'
import { Mic, Undo2 } from 'lucide-react'
import { getStoredToken } from '@core/authHeader'
import { onSessionChange, sessionEpoch } from '@core/sessionEpoch'
import type { VoiceTarget } from '@core/voiceContext'
import { insertSpeech } from '../lib/tinyAsr/contract'
import { useMicAction } from './companionMic'
import DictationDialog from './DictationDialog'

function snapshot(field: VoiceTarget['field']) {
  return {
    value: field.value,
    from: field.selectionStart ?? field.value.length,
    to: field.selectionEnd ?? field.value.length,
    direction: field.selectionDirection ?? 'none',
    epoch: sessionEpoch(),
    marker: getStoredToken(),
    url: location.href,
  }
}
type Snapshot = ReturnType<typeof snapshot>
function current(field: VoiceTarget['field'], s: Snapshot) {
  return (
    field.isConnected &&
    !field.readOnly &&
    !field.disabled &&
    field.getClientRects().length > 0 &&
    s.marker === getStoredToken() &&
    s.epoch === sessionEpoch() &&
    s.url === location.href
  )
}
export default function DictationControl({
  field,
  value: controlledValue,
  onText,
  dismiss,
  lang,
  fixed,
}: VoiceTarget) {
  const ref = useRef<HTMLDivElement>(null)
  const [selection, select] = useState<Snapshot>()
  const [undo, setUndo] = useState<{ original: Snapshot; after: string }>()
  const mic = useMicAction()
  const busy = !!mic && mic.state !== 'idle'
  const id = useId()
  const label =
    field.labels?.[0]?.textContent?.trim() ||
    field.getAttribute('aria-label') ||
    field.placeholder ||
    field.name
  const en = document.documentElement.lang === 'en'
  useLayoutEffect(() => {
    const bar = ref.current
    if (!bar) return
    if (
      busy ||
      (!selection && document.activeElement !== field && !bar.contains(document.activeElement))
    ) {
      dismiss()
      return
    }
    const previous = field.style.paddingRight
    const inset = Math.max(0, parseFloat(getComputedStyle(field).paddingRight) - 12) || 0
    function place() {
      if (!bar) return
      const r = field.getBoundingClientRect()
      if (!r.width || r.bottom <= 0 || r.top >= window.innerHeight) {
        dismiss()
        return
      }
      field.style.setProperty('padding-right', inset + bar.offsetWidth + 6 + 'px')
      bar.style.left =
        Math.max(4, Math.min(innerWidth - bar.offsetWidth - 4, r.right - bar.offsetWidth - inset)) +
        'px'
      bar.style.top = r.bottom - Math.min(44, r.height / 2 + 22) + 'px'
    }
    if (!selection) bar.showPopover?.()
    else bar.hidePopover?.()
    place()
    const resize = new ResizeObserver(place)
    resize.observe(field, { box: 'border-box' })
    resize.observe(bar)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    window.visualViewport?.addEventListener('resize', place)
    function outside(e: Event) {
      if (!selection && e.target !== field && e.target instanceof Node && !bar?.contains(e.target))
        dismiss()
    }
    document.addEventListener('focusin', outside)
    document.addEventListener('pointerdown', outside)
    const unlisten = onSessionChange(dismiss)
    return () => {
      resize.disconnect()
      field.style.setProperty('padding-right', previous)
      unlisten()
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('resize', place)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('pointerdown', outside)
    }
  }, [field, dismiss, selection, busy])
  function restore(
    value: string,
    from: number,
    to = from,
    direction: Snapshot['direction'] = 'none',
  ) {
    onText(value)
    select(undefined)
    field.focus({ preventScroll: true })
    requestAnimationFrame(() => {
      if (field.isConnected && field.value === value && document.activeElement === field)
        field.setSelectionRange(from, to, direction)
    })
  }
  function insert(text: string) {
    if (
      !selection ||
      busy ||
      !current(field, selection) ||
      field.value !== selection.value ||
      field.selectionStart !== selection.from ||
      field.selectionEnd !== selection.to
    )
      return false
    const result = insertSpeech(
      field.value,
      selection.from,
      selection.to,
      text,
      field.maxLength,
      field.tagName === 'INPUT',
    )
    setUndo({ original: selection, after: result.text })
    restore(result.text, result.caret)
    return true
  }
  return (
    <>
      <div
        ref={ref}
        popover="manual"
        style={{
          display: selection ? 'none' : 'flex',
          position: 'fixed',
          inset: 'auto',
          margin: 0,
        }}
        className="z-[100] flex items-center border-0 p-0 bg-transparent text-content"
      >
        {undo && controlledValue === undo.after && (
          <button
            type="button"
            className="grid size-11 place-items-center"
            aria-label={en ? 'Undo insertion' : 'Hoàn tác chèn chữ'}
            onClick={() => {
              if (current(field, undo.original) && field.value === undo.after)
                restore(
                  undo.original.value,
                  undo.original.from,
                  undo.original.to,
                  undo.original.direction,
                )
              setUndo(undefined)
            }}
          >
            <Undo2 size={17} aria-hidden />
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          title={en ? 'Dictate on this device' : 'Nhập chữ trên máy'}
          aria-haspopup="dialog"
          aria-controls={selection ? id : undefined}
          aria-label={(en ? 'Dictate into ' : 'Nhập bằng giọng nói vào ') + label}
          className="grid size-11 place-items-center rounded-full text-content hover:bg-accent-500/15 disabled:opacity-70"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => select(snapshot(field))}
        >
          <span className="grid size-8 place-items-center rounded-full bg-accent-500 text-[#09090b]">
            <Mic size={17} aria-hidden />
          </span>
          <span className="sr-only">
            {busy ? (en ? 'Mic busy' : 'Mic đang bận') : en ? 'Dictate' : 'Nhập bằng giọng nói'}
          </span>
        </button>
      </div>
      {selection &&
        !busy &&
        createPortal(
          <DictationDialog
            id={id}
            label={label}
            lang={lang ?? (en ? 'en' : 'vi')}
            fixed={fixed}
            en={en}
            isCurrent={() => current(field, selection)}
            onInsert={insert}
            close={() => {
              select(undefined)
              if (field.isConnected) field.focus({ preventScroll: true })
            }}
          />,
          document.body,
        )}
    </>
  )
}
