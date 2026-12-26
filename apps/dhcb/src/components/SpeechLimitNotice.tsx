// Hiện lời báo khi giọng đọc hết lượt (lib/speechLimit.ts) — một lần mỗi phiên trang.
import { useEffect, useRef } from 'react'
import { useToast } from '@core/ToastProvider'
import { SPEECH_LIMIT_EVENT } from '../lib/speechLimit'

export default function SpeechLimitNotice() {
  const toast = useToast()
  const shown = useRef(false)
  useEffect(() => {
    const onLimit = (e: Event) => {
      if (shown.current) return
      shown.current = true
      toast.error((e as CustomEvent<string>).detail)
    }
    window.addEventListener(SPEECH_LIMIT_EVENT, onLimit)
    return () => window.removeEventListener(SPEECH_LIMIT_EVENT, onLimit)
  }, [toast])
  return null
}
