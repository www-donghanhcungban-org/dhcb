import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Bot } from 'lucide-react'
import { PageShell } from '@core/PageShell'
import {
  guideSchema,
  isProgram,
  programs,
  snapshotSchema,
  currentOffers,
  type Guide,
  type Offer,
  type Program,
} from '@dhcb/core-contracts/offers'
import Layout from '../../components/Layout'
import { useLang } from '../../context/useLang'
import { usePageTitle } from '../../lib/usePageTitle'
import OfferWarning from './OfferWarning'

// 'loading' → đang tải · 'pending' → ưu đãi còn nhưng chưa có hướng dẫn (máy viết mỗi ngày) ·
// 'gone' → ưu đãi không còn hiển thị · 'error' → lỗi mạng/máy chủ.
type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'gone' }
  | { kind: 'pending'; offer: Offer }
  | { kind: 'ready'; offer: Offer; guide: Guide }

const options = (signal: AbortSignal): RequestInit => ({
  signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  credentials: 'omit',
  cache: 'no-store',
})

function useGuide(id: Program) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const list = await fetch('/api/offers', options(controller.signal))
        if (!list.ok) throw Error()
        const offer = currentOffers(snapshotSchema.parse(await list.json())).find(
          (row) => row.id === id,
        )
        if (!offer) return setState({ kind: 'gone' })
        const res = await fetch('/api/offers?guide=' + id, options(controller.signal))
        if (res.status === 404) return setState({ kind: 'pending', offer })
        if (!res.ok) throw Error()
        setState({ kind: 'ready', offer, guide: guideSchema.parse(await res.json()) })
      } catch {
        if (!controller.signal.aborted) setState({ kind: 'error' })
      }
    }
    void load()
    return () => controller.abort()
  }, [id, attempt])
  return {
    state,
    retry: () => {
      setState({ kind: 'loading' })
      retry((n) => n + 1)
    },
  }
}

const heading = 'text-xl font-bold'
const card = 'space-y-2 rounded-2xl border border-line-subtle bg-surface-card p-5'
const button =
  'flex min-h-11 items-center justify-between gap-3 rounded-xl bg-surface-raised px-4 font-semibold underline'

function Body({
  id,
  state,
  vi,
  retry,
}: {
  id: Program
  state: State
  vi: boolean
  retry: () => void
}) {
  const p = programs[id]
  const official = (
    <a
      href={p.url}
      rel="noopener noreferrer"
      target="_blank"
      aria-describedby="guide-warning"
      className={button}
    >
      {vi ? 'Mở trang chính thức của' : 'Open the official page of'} {p.brand}
      <ArrowUpRight aria-hidden="true" size={18} />
    </a>
  )
  if (state.kind === 'loading') return <p role="status">{vi ? 'Đang tải…' : 'Loading…'}</p>
  if (state.kind === 'error')
    return (
      <p role="alert">
        {vi ? 'Không tải được hướng dẫn.' : 'Could not load the guide.'}{' '}
        <button className="min-h-11 underline" onClick={retry}>
          {vi ? 'Thử lại' : 'Retry'}
        </button>
      </p>
    )
  if (state.kind === 'gone')
    return (
      <div className="space-y-3">
        <p>
          {vi
            ? 'Ưu đãi này hiện không còn trong danh sách đã xác minh (có thể đã hết hạn hoặc chưa kiểm tra lại gần đây).'
            : 'This offer is not in the verified list right now (it may have expired or not been re-checked recently).'}
        </p>
        <Link to="/uu-dai" className={button}>
          {vi ? 'Xem các ưu đãi khác' : 'See other offers'}
        </Link>
      </div>
    )
  const { offer } = state
  const checked = new Date(offer.checkedAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
  })
  const summary = (
    <section className={card} aria-labelledby="guide-offer">
      <h2 id="guide-offer" className={heading}>
        {vi ? 'Ưu đãi đã xác minh' : 'Verified offer'}
      </h2>
      <p lang="en" className="border-l-4 border-sky-500 pl-3 font-semibold">
        {offer.benefit}
      </p>
      <p className="text-sm">
        {p.terms[vi ? 0 : 1]} · <span lang="en">{offer.condition}</span>
      </p>
      <p className="text-sm">
        {vi ? 'Máy kiểm tra' : 'Machine checked'} · {checked}
      </p>
    </section>
  )
  if (state.kind === 'pending')
    return (
      <div className="space-y-4">
        {summary}
        <p role="status">
          {vi
            ? 'Hướng dẫn đăng ký tiếng Việt cho ưu đãi này đang được chuẩn bị. Máy viết hướng dẫn mỗi ngày, hãy quay lại sau. Trong lúc chờ, bạn có thể đọc trên trang chính thức.'
            : 'The Vietnamese registration guide for this offer is being prepared. It is written daily, so please check back later. Meanwhile you can read the official page.'}
        </p>
        {official}
      </div>
    )
  const { guide } = state
  const written = new Date(guide.generatedAt).toLocaleDateString(vi ? 'vi-VN' : 'en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
  })
  const list = (items: string[]) => (
    <ul className="list-disc space-y-1 pl-6">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
  return (
    <div className="space-y-5">
      {summary}
      {!vi && (
        <p role="note">This guide is written in Vietnamese. The official page is in English.</p>
      )}
      <div lang="vi" className="space-y-5 leading-relaxed">
        <section className={card} aria-labelledby="guide-summary">
          <h2 id="guide-summary" className={heading}>
            Tóm tắt
          </h2>
          <p>{guide.summary}</p>
        </section>
        {guide.eligibility.length > 0 && (
          <section className={card} aria-labelledby="guide-eligibility">
            <h2 id="guide-eligibility" className={heading}>
              Ai đủ điều kiện
            </h2>
            {list(guide.eligibility)}
          </section>
        )}
        <section className={card} aria-labelledby="guide-steps">
          <h2 id="guide-steps" className={heading}>
            Các bước đăng ký
          </h2>
          <ol className="list-decimal space-y-3 pl-6">
            {guide.steps.map((step) => (
              <li key={step.title}>
                <strong>{step.title}</strong>
                <p>{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>
        {guide.documents.length > 0 && (
          <section className={card} aria-labelledby="guide-documents">
            <h2 id="guide-documents" className={heading}>
              Cần chuẩn bị
            </h2>
            {list(guide.documents)}
          </section>
        )}
        <section className={card} aria-labelledby="guide-cautions">
          <h2 id="guide-cautions" className={heading}>
            Lưu ý
          </h2>
          {list(guide.cautions)}
        </section>
        {guide.notStated.length > 0 && (
          <section className={card} aria-labelledby="guide-unknown">
            <h2 id="guide-unknown" className={heading}>
              Chưa rõ trên trang chính thức
            </h2>
            {list(guide.notStated)}
          </section>
        )}
      </div>
      <p className="flex items-start gap-2 text-sm leading-relaxed">
        <Bot size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>
          {vi
            ? 'Hướng dẫn do trí tuệ nhân tạo (Claude Sonnet) tóm tắt từ trang chính thức của ' +
              p.brand +
              ' ngày ' +
              written +
              ', có thể thiếu sót hoặc đã cũ. Luôn đối chiếu với trang chính thức trước khi nộp hồ sơ.'
            : 'This guide was summarised by AI (Claude Sonnet) from the official ' +
              p.brand +
              ' pages on ' +
              written +
              ' and may be incomplete or outdated. Always check the official page before applying.'}
        </span>
      </p>
      {official}
    </div>
  )
}

function GuideView({ id }: { id: Program }) {
  const { lang } = useLang()
  const vi = lang === 'vi'
  const title =
    (vi ? 'Hướng dẫn đăng ký ' : 'How to apply · ') + programs[id].brand + ' ' + programs[id].name
  usePageTitle(title)
  const { state, retry } = useGuide(id)
  return (
    <div className="min-h-dvh bg-zinc-950 text-content">
      <Layout title={title} />
      <PageShell className="space-y-5">
        <Link
          to="/uu-dai"
          className="inline-flex min-h-11 items-center gap-2 font-semibold underline"
        >
          <ArrowLeft size={18} aria-hidden="true" />
          {vi ? 'Tất cả ưu đãi' : 'All offers'}
        </Link>
        <h1 className="text-2xl font-bold">{title}</h1>
        <OfferWarning vi={vi} id="guide-warning" />
        <Body id={id} state={state} vi={vi} retry={retry} />
      </PageShell>
    </div>
  )
}

// Mã lạ chuyển thẳng về danh sách, không gọi API.
export default function OfferGuide() {
  const { id = '' } = useParams<{ id: string }>()
  return isProgram(id) ? <GuideView key={id} id={id} /> : <Navigate to="/uu-dai" replace />
}
