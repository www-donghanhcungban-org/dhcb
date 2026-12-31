import { lazy, Suspense, type ReactNode } from 'react'
import { VoiceContext, type VoiceTarget, type Group } from '@core/voiceContext'
const groups = new Set((import.meta.env.VITE_TINYASR_GROUPS ?? '').split(','))
const DictationControl = lazy(() => import('./DictationControl'))
function Control(props: VoiceTarget) {
  return (
    <Suspense fallback={null}>
      <DictationControl {...props} />
    </Suspense>
  )
}
const config = { enabled: (group: Group) => groups.has(group), Control }
export function VoiceProvider({ children }: { children: ReactNode }) {
  return <VoiceContext.Provider value={config}>{children}</VoiceContext.Provider>
}
