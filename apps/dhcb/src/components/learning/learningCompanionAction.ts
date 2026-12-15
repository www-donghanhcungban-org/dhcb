import type { MouseEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { learningActivity } from '../../lib/learningCompanion'
import { useActiveCefrCompanion } from './cefrCompanionScope'

export const OPEN_LEARNING_COMPANION = 'dhcb:open-learning-companion'

export function useLearningCompanionContext() {
  const { user, loading, isGuest } = useAuth()
  const { pathname, key } = useLocation()
  const cefr = useActiveCefrCompanion(pathname, key, user?.id)
  const activity =
    user && !loading && !isGuest ? (cefr?.activity ?? learningActivity(pathname)) : undefined
  return { user, activity, scope: activity ? JSON.stringify([user?.id, key, cefr?.identity]) : '' }
}

export function useLearningCompanionAction() {
  const { activity } = useLearningCompanionContext()
  if (!activity) return undefined
  return (event: MouseEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    window.dispatchEvent(new CustomEvent(OPEN_LEARNING_COMPANION))
  }
}
