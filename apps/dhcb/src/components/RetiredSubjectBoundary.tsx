import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageShell } from '@core/PageShell'
import Layout from './Layout'
import { usePageTitle } from '../lib/usePageTitle'

const RETIRED_SUBJECTS = new Set(['mathematics', 'physics', 'chemistry', 'biology'])

function RetiredSubjectPage() {
  usePageTitle('Môn học không còn mở | Đồng Hành')
  return (
    <>
      <Layout />
      <PageShell width="reading">
        <h1 className="text-2xl font-bold text-content-primary">Môn học này không còn mở</h1>
        <p className="mt-4 text-content-primary">
          Đồng Hành hiện có hai môn Tiếng Anh và Lập trình.
        </p>
        <Link className="mt-4 inline-block underline text-content-primary" to="/goc-hoc-tap">
          Xem các môn học
        </Link>
      </PageShell>
    </>
  )
}

/** Chặn link cũ của bốn môn mà không ảnh hưởng các môn dùng chung tuyến. */
export default function RetiredSubjectBoundary({ children }: { children: ReactNode }) {
  const { subjectId } = useParams<{ subjectId: string }>()
  return subjectId && RETIRED_SUBJECTS.has(subjectId) ? <RetiredSubjectPage /> : children
}
