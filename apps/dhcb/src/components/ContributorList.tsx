// Danh sách người đóng góp trên /dong-gop. Tên đã che ở máy chủ.
import { ContributorsSchema } from '@dhcb/core-contracts/donation'
import LoadError from './LoadError'
import { Skeleton } from './Skeleton'
import { useAsyncLoad } from '../lib/useAsyncLoad'

async function fetchContributors() {
  const res = await fetch('/api/contributors')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return ContributorsSchema.parse(await res.json()).contributors
}

export default function ContributorList({ vi }: { vi: boolean }) {
  const { state, retry } = useAsyncLoad(fetchContributors, {
    lang: vi ? 'vi' : 'en',
    errorMessage: vi ? 'Không tải được danh sách đóng góp.' : 'Could not load the contributors.',
  })

  if (state.status === 'error')
    return <LoadError message={state.message} onRetry={retry} lang={vi ? 'vi' : 'en'} />
  if (state.status !== 'ready') return <Skeleton className="h-24 w-full rounded-xl" />
  if (state.data.length === 0)
    return (
      <p className="text-sm text-content-secondary">
        {vi ? 'Chưa có khoản đóng góp nào được ghi nhận.' : 'No contributions recorded yet.'}
      </p>
    )
  return (
    <ul className="divide-y divide-line-subtle text-sm">
      {state.data.map((item, i) => (
        <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
          <span className="font-medium text-white">
            {item.name ?? (vi ? 'Ẩn danh' : 'Anonymous')}
          </span>
          <span className="text-content-secondary">
            {item.amountVnd.toLocaleString('vi-VN')}đ · {item.date.split('-').reverse().join('/')}
          </span>
        </li>
      ))}
    </ul>
  )
}
