import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorBoundary } from '../ErrorBoundary'
import { OPEN_LEARNING_COMPANION, useLearningCompanionContext } from './learningCompanionAction'

const Helper = lazy(() => import('./LearningCompanionPanel'))

export default function LearningCompanionHost() {
  const { user, activity, scope } = useLearningCompanionContext()
  const [state, setState] = useState({ scope, open: false })
  if (state.scope !== scope) setState({ scope, open: false })
  const open = !!scope && scope === state.scope && state.open
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!scope) return
    function show() {
      if (dialog.current?.open) return
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setState({ scope, open: true })
    }
    window.addEventListener(OPEN_LEARNING_COMPANION, show)
    return () => window.removeEventListener(OPEN_LEARNING_COMPANION, show)
  }, [scope])

  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    element.showModal()
    return () => {
      if (element.open) element.close()
      if (opener.current?.isConnected) opener.current.focus()
      opener.current = null
    }
  }, [open])

  if (!open || !user || !activity) return null
  return (
    <dialog
      ref={dialog}
      lang="vi"
      aria-labelledby="learning-companion-title"
      onCancel={(event) => {
        event.preventDefault()
        setState({ scope, open: false })
      }}
      className="m-auto max-h-[88dvh] w-[min(94vw,42rem)] max-w-none flex-col overflow-hidden rounded-2xl border border-line-subtle bg-surface-card p-0 text-content shadow-xl backdrop:bg-black/70 open:flex"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-6 sm:pt-6">
        <h2 id="learning-companion-title" className="text-lg font-bold">
          Bạn Đồng Hành · {activity[0]}
        </h2>
        <button
          type="button"
          className="tap-44 shrink-0 rounded-lg border border-line-subtle px-3"
          onClick={() => setState({ scope, open: false })}
        >
          Đóng
        </button>
      </header>
      <div className="min-h-0 overflow-y-auto px-4 pb-4 sm:px-6 sm:pb-6">
        <Link to="/ban-dong-hanh" className="inline-flex min-h-11 items-center underline">
          Mở Bạn Đồng Hành toàn trang
        </Link>
        <ErrorBoundary>
          <Suspense fallback={<p role="status">Đang mở trợ giúp…</p>}>
            <Helper
              activity={activity}
              userId={user.id}
              gender={'gender' in user ? user.gender : undefined}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    </dialog>
  )
}
