import { useEffect, useState } from 'react'
import { ArrowUpRight, ShieldAlert, TicketPercent } from 'lucide-react'
import { PageShell } from '@core/PageShell'
import {
  programs,
  groups,
  currentOffers,
  snapshotSchema,
  type Offer,
} from '@dhcb/core-contracts/offers'
import Layout from '../../components/Layout'
import { useLang } from '../../context/useLang'
import { usePageTitle } from '../../lib/usePageTitle'

const field =
  'min-h-11 min-w-0 rounded-xl border border-line-strong bg-surface-card px-3 text-base text-content'
export default function Offers() {
  const { lang } = useLang()
  const vi = lang === 'vi',
    idx = vi ? 0 : 1
  const title = vi ? 'Ưu đãi công nghệ' : 'Tech offers'
  usePageTitle(title)
  const [rows, setRows] = useState<Offer[] | null>(null)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const [query, search] = useState('')
  const [brand, chooseBrand] = useState('')
  const [group, chooseGroup] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let loading = false
    const load = async () => {
      if (loading) return
      loading = true
      try {
        const res = await fetch('/api/offers', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          credentials: 'omit',
          cache: 'no-store',
        })
        if (!res.ok) throw Error()
        const data = snapshotSchema.parse(await res.json())
        if (!controller.signal.aborted) {
          setRows(currentOffers(data))
          setError(false)
        }
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        loading = false
      }
    }
    void load()
    const refresh = setInterval(() => {
      if (!document.hidden) void load()
    }, 15 * 60000)
    const timer = setInterval(() => {
      setRows((old) => old && currentOffers(old))
    }, 30000)
    window.addEventListener('focus', load)
    return () => {
      controller.abort()
      clearInterval(refresh)
      clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [attempt])
  const list = (rows ?? []).filter((row) => {
    const p = programs[row.id]
    return (
      (!brand || p.brand === brand) &&
      (!group || p.group === group) &&
      [p.name, p.brand, p.terms[idx], row.benefit, row.condition]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim())
    )
  })
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(vi ? 'vi-VN' : 'en-GB', { timeZone: 'Asia/Ho_Chi_Minh' })
  return (
    <div className="min-h-dvh bg-zinc-950 text-content">
      <Layout title={title} />
      <PageShell className="space-y-5">
        <div className="flex items-center gap-3">
          <TicketPercent aria-hidden="true" size={30} />
          <h1 className="text-2xl font-bold">{title}</h1>
        </div>
        <p>
          {vi
            ? 'Tìm gói miễn phí, tín dụng đám mây và phần mềm giáo dục. Máy kiểm tra hằng ngày và trích nguyên văn từ nhà cung cấp.'
            : 'Find free plans, cloud credits and education tools. Checked daily by software with excerpts in the original language.'}
        </p>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
          <input
            type="search"
            className={field}
            value={query}
            onChange={(e) => search(e.target.value)}
            aria-label={vi ? 'Tìm ưu đãi' : 'Search offers'}
            placeholder={vi ? 'Tìm theo tên hoặc quyền lợi' : 'Search programs or benefits'}
          />
          <select
            className={field}
            aria-label={vi ? 'Nhà cung cấp' : 'Provider'}
            value={brand}
            onChange={(e) => chooseBrand(e.target.value)}
          >
            <option value="">{vi ? 'Tất cả hãng' : 'All providers'}</option>
            {[...new Set((rows ?? []).map((r) => programs[r.id].brand))].sort().map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
          <select
            className={field}
            aria-label={vi ? 'Đối tượng' : 'Audience'}
            value={group}
            onChange={(e) => chooseGroup(e.target.value)}
          >
            <option value="">{vi ? 'Mọi đối tượng' : 'All audiences'}</option>
            {Object.entries(groups).map(([id, names]) => (
              <option key={id} value={id}>
                {names[idx]}
              </option>
            ))}
          </select>
        </div>
        <aside
          id="offer-warning"
          className="rounded-2xl border border-line-strong bg-surface-raised p-4 text-sm leading-relaxed"
        >
          <h2 className="mb-1 flex items-center gap-2 font-bold">
            <ShieldAlert size={18} aria-hidden="true" />
            {vi ? 'Tránh phát sinh phí' : 'Avoid unexpected charges'}
          </h2>
          {vi
            ? 'Kiểm tra giá sau ưu đãi. Nếu không muốn trả phí, hãy tắt gia hạn, hủy dịch vụ và xóa tài nguyên tính phí đúng hạn. Sau khi đăng ký, nên khóa thẻ nếu không cần dùng. Khóa thẻ có thể không chặn khoản thu định kỳ. Trong phạm vi pháp luật cho phép, DHCB không chịu trách nhiệm về phí do nhà cung cấp thu.'
            : 'Check the price after the offer. To avoid charges, disable renewal, cancel services and delete billable resources on time. Consider locking your card after signup if unused. Recurring charges may still go through. To the extent permitted by law, DHCB is not liable for provider fees.'}
        </aside>
        {error ? (
          <p role="alert">
            {vi ? 'Không tải được ưu đãi.' : 'Could not load offers.'}{' '}
            <button
              className="min-h-11 underline"
              onClick={() => {
                setError(false)
                retry(attempt + 1)
              }}
            >
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </p>
        ) : !rows ? (
          <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <p role="status" className="font-semibold">
                {list.length} {vi ? 'ưu đãi' : 'offers'}
              </p>
              {(query || brand || group) && (
                <button
                  className="min-h-11 underline"
                  onClick={() => {
                    search('')
                    chooseBrand('')
                    chooseGroup('')
                  }}
                >
                  {vi ? 'Xóa bộ lọc' : 'Clear filters'}
                </button>
              )}
            </div>
            {!list.length && (
              <p>
                {rows.length
                  ? vi
                    ? 'Không có kết quả phù hợp.'
                    : 'No matching offers.'
                  : vi
                    ? 'Chưa có ưu đãi được xác minh gần đây. Hãy quay lại sau.'
                    : 'No recently verified offers. Please check back later.'}
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {list.map((r) => {
                const p = programs[r.id]
                return (
                  <article
                    key={r.id}
                    className="flex flex-col gap-3 rounded-2xl border border-line-subtle bg-surface-card p-5 [overflow-wrap:anywhere]"
                  >
                    <p className="text-sm font-medium">
                      {p.brand} · {groups[p.group][idx]}
                    </p>
                    <h2 className="text-xl font-bold">{p.name}</h2>
                    <p
                      lang={r.id === 'fpt' ? 'vi' : 'en'}
                      className="border-l-4 border-sky-500 pl-3 font-semibold"
                    >
                      {r.benefit}
                    </p>
                    <p className="text-sm">
                      {p.terms[idx]} ·{' '}
                      <span lang={r.id === 'fpt' ? 'vi' : 'en'}>{r.condition}</span>
                    </p>
                    <p className="mt-auto text-sm">
                      {vi ? 'Hạn đăng ký' : 'Deadline'} ·{' '}
                      {r.expiresAt ? date(r.expiresAt) : vi ? 'Chưa công bố' : 'Not announced'}
                      <br />
                      {vi ? 'Máy kiểm tra' : 'Machine checked'} · {date(r.checkedAt)}
                    </p>
                    <a
                      href={p.url}
                      rel="noopener noreferrer"
                      target="_blank"
                      aria-describedby="offer-warning"
                      className="flex min-h-11 items-center justify-between rounded-xl bg-surface-raised px-4 font-semibold underline"
                    >
                      {vi ? 'Xem tại' : 'View on'} {p.brand}
                      <ArrowUpRight aria-hidden="true" size={18} />
                    </a>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </PageShell>
    </div>
  )
}
