import { useLayoutEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import type { LearningActivity } from '../../lib/learningCompanion'

const activityByKind = {
  roadmap: ['Lộ trình tiếng Anh', 'Gợi ý cách lên kế hoạch luyện tiếng Anh hôm nay.'],
  grammar: ['Ngữ pháp CEFR', 'Gợi ý cách tự đặt câu với điểm ngữ pháp đang học.'],
  vocabulary: ['Từ vựng CEFR', 'Gợi ý cách nhớ và sử dụng một từ mới.'],
  dialogue: ['Hội thoại CEFR', 'Gợi ý cách mở đầu một tình huống hội thoại.'],
} as const satisfies Record<string, LearningActivity>
export type CefrCompanionKind = keyof typeof activityByKind

type Scope = {
  route: string
  account: string
  mode: CefrCompanionKind
  // Chỉ dùng để đóng hộp cũ khi đổi bài trong cùng URL; không đi vào API.
  identity: string
}

export function createCefrScopeStore() {
  let current: Scope | null = null
  const watchers = new Set<() => void>()
  const emit = () => watchers.forEach((watch) => watch())
  return {
    get: () => current,
    subscribe(watch: () => void) {
      watchers.add(watch)
      return () => {
        watchers.delete(watch)
      }
    },
    enable(scope: Scope) {
      current = scope
      emit()
      return () => {
        if (current !== scope) return
        current = null
        emit()
      }
    },
  }
}

const cefrScopes = createCefrScopeStore()
const absent = () => null
const cefrPath = /^\/goc-hoc-tap\/english\/lo-trinh\/[a-c][12]\/?$/i

// Chỉ trang CEFR biết thực tế đang học hay thi, không suy từ URL hoặc dữ liệu bài.
export function useCefrCompanionScope(
  account: string,
  mode: CefrCompanionKind | undefined,
  identity: string,
) {
  const { key, pathname } = useLocation()
  useLayoutEffect(() => {
    if (!account || !mode || !cefrPath.test(pathname)) return
    return cefrScopes.enable({ route: key, account, mode, identity })
  }, [account, identity, key, mode, pathname])
}

export function useActiveCefrCompanion(pathname: string, route: string, account?: string) {
  const scope = useSyncExternalStore(cefrScopes.subscribe, cefrScopes.get, absent)
  if (!cefrPath.test(pathname) || !scope || scope.route !== route || scope.account !== account)
    return
  return { activity: activityByKind[scope.mode], identity: scope.identity }
}
