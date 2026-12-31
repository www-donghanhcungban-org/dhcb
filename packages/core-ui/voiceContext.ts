import { createContext, type ComponentType } from 'react'
export type Field = HTMLInputElement | HTMLTextAreaElement
export type VoiceTarget = {
  field: Field
  value: string
  onText: (value: string) => void
  lang?: 'vi' | 'en'
  fixed?: boolean
  dismiss: () => void
}
export type Group = 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7'
export const VoiceContext = createContext<{
  enabled: (group: Group) => boolean
  Control: ComponentType<VoiceTarget>
} | null>(null)
