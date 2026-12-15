import type { MouseEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { learningActivity } from '../../lib/learningCompanion'

export const OPEN_LEARNING_COMPANION = 'dhcb:open-learning-companion'

export function useLearningCompanionAction() {
  const { user, loading, isGuest } = useAuth()
  const { pathname } = useLocation()
  if (!user || loading || isGuest || !learningActivity(pathname)) return undefined
  return (event: MouseEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    window.dispatchEvent(new CustomEvent(OPEN_LEARNING_COMPANION))
  }
}
