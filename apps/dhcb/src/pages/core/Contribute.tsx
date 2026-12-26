// Trang "Đóng góp" (/dong-gop) — người dùng góp sức duy trì và phát triển dự án vì cộng đồng.
// Đóng góp không đổi lấy quyền lợi. Đặc tả: docs/specs/2026-12-26-mien-phi-va-dong-gop.md
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, HeartHandshake, MessageSquareHeart, Share2 } from 'lucide-react'
import { z } from 'zod'
import { buildDonationNote } from '@dhcb/core-contracts/donation'
import ContributorList from '../../components/ContributorList'
import { MAIN_CONTENT_ID } from '@core/PageShell'
import { buttonClass } from '@core/buttonStyles'
import { useToast } from '@core/ToastProvider'
import Layout from '../../components/Layout'
import LoadError from '../../components/LoadError'
import { Skeleton } from '../../components/Skeleton'
import { useLang } from '../../context/useLang'
import { useAsyncLoad } from '../../lib/useAsyncLoad'
import { usePageTitle } from '../../lib/usePageTitle'

const SupportInfoSchema = z.object({
  bankAccount: z.string().min(1),
  bankName: z.string().min(1),
  transferNote: z.string().min(1),
})

async function fetchSupportInfo() {
  const res = await fetch('/api/support-info')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return SupportInfoSchema.parse(await res.json())
}

const AMOUNTS = [20_000, 50_000, 100_000, 200_000]
const card = 'rounded-2xl border border-line-subtle bg-surface-card p-4 sm:p-5 space-y-3'

export default function Contribute() {
  const vi = useLang().lang === 'vi'
  usePageTitle('Đóng góp vì cộng đồng | Đồng Hành Cùng Bạn')
  const toast = useToast()
  const [amount, setAmount] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [donorName, setDonorName] = useState('')
  const note = buildDonationNote(donorName)
  const { state, retry } = useAsyncLoad(fetchSupportInfo, {
    lang: vi ? 'vi' : 'en',
    errorMessage: vi
      ? 'Không tải được thông tin chuyển khoản.'
      : 'Could not load the transfer details.',
  })
  const info = state.status === 'ready' ? state.data : null
  const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`

  const qrUrl = info
    ? `https://qr.sepay.vn/img?${new URLSearchParams({
        acc: info.bankAccount,
        bank: info.bankName,
        ...(amount ? { amount: String(amount) } : {}),
        des: note,
      }).toString()}`
    : ''

  async function copyAccount(account: string) {
    try {
      await navigator.clipboard.writeText(account)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(
        vi ? 'Trình duyệt chặn sao chép. Hãy chép tay số tài khoản.' : 'Copying was blocked.',
      )
    }
  }

  return (
    <div className="min-h-dvh bg-zinc-950">
      <Layout title={vi ? 'Đóng góp' : 'Contribute'} />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="focus:outline-none max-w-3xl mx-auto px-4 pt-6 pb-[calc(1.5rem+var(--bnav-h))] space-y-5"
      >
        <header className="space-y-2">
          <h1 tabIndex={-1} className="text-2xl font-bold text-white focus:outline-none">
            {vi ? 'Cùng nuôi một dự án vì cộng đồng' : 'Help sustain a community project'}
          </h1>
          <p className="read-measure text-sm leading-relaxed text-content-secondary">
            {vi
              ? 'Đồng Hành Cùng Bạn miễn phí cho mọi người học. Đóng góp của bạn giúp trả tiền máy chủ, giọng đọc và AI, và để soạn thêm bài học.'
              : 'Đồng Hành Cùng Bạn is free for every learner. Contributions help pay for servers, voices and AI, and for new lessons.'}
          </p>
          <p className="read-measure text-sm leading-relaxed text-content-secondary">
            {vi
              ? 'Góp bao nhiêu cũng được, không góp vẫn học đầy đủ. Đóng góp là tự nguyện và không đổi lấy quyền lợi riêng.'
              : 'Any amount helps, and you can learn everything without contributing. Contributions are voluntary and buy no extra benefits.'}
          </p>
        </header>

        <section aria-labelledby="gop-tien" className={card}>
          <h2 id="gop-tien" className="flex items-center gap-2 text-base font-bold text-white">
            <HeartHandshake className="h-5 w-5 text-accent-400" aria-hidden="true" />
            {vi ? 'Chuyển khoản' : 'Bank transfer'}
          </h2>

          {state.status === 'error' ? (
            <LoadError
              message={state.message}
              onRetry={retry}
              lang={vi ? 'vi' : 'en'}
              hint={
                vi
                  ? 'Bạn vẫn học bình thường. Thử lại sau ít phút nhé.'
                  : 'Learning still works. Please try again in a few minutes.'
              }
            />
          ) : !info ? (
            <div aria-busy="true" aria-label={vi ? 'Đang tải' : 'Loading'} className="space-y-3">
              <Skeleton className="h-11 w-full rounded-xl" />
              <Skeleton className="mx-auto h-52 w-52 rounded-xl" />
              <Skeleton className="h-24 w-full rounded-xl" />
            </div>
          ) : (
            <>
              <div
                role="group"
                aria-label={vi ? 'Chọn số tiền' : 'Choose an amount'}
                className="flex flex-wrap gap-2"
              >
                {[null, ...AMOUNTS].map((value) => (
                  <button
                    key={value ?? 'any'}
                    type="button"
                    aria-pressed={amount === value}
                    onClick={() => setAmount(value)}
                    className={`tap-44 rounded-xl border px-3 text-sm font-medium transition-colors ${
                      amount === value
                        ? 'border-accent-500/60 bg-accent-500/15 text-white'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    {value ? vnd(value) : vi ? 'Tuỳ tâm' : 'Any amount'}
                  </button>
                ))}
              </div>
              <div className="space-y-1">
                <label htmlFor="ten-hien-thi" className="text-sm font-medium text-white">
                  {vi ? 'Tên hiển thị (không bắt buộc)' : 'Display name (optional)'}
                </label>
                <input
                  id="ten-hien-thi"
                  value={donorName}
                  maxLength={20}
                  autoComplete="off"
                  onChange={(e) => setDonorName(e.target.value)}
                  className="tap-44 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm text-white"
                />
                <p className="text-xs leading-relaxed text-content-secondary">
                  {vi
                    ? 'Danh sách công khai chỉ hiện chữ cái đầu mỗi từ, số tiền và ngày. Để trống thì hiện "Ẩn danh". Đổi tên xong hãy quét lại mã.'
                    : 'The public list shows only the first letter of each word, the amount and the date. Leave empty to stay anonymous. Scan the code again after changing it.'}
                </p>
              </div>
              <img
                src={qrUrl}
                width={208}
                height={208}
                alt={vi ? 'Mã QR chuyển khoản đóng góp' : 'QR code for the transfer'}
                className="mx-auto h-52 w-52 rounded-xl border border-zinc-700 bg-[#fff] p-1"
              />
              <dl className="space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-content-secondary">{vi ? 'Ngân hàng' : 'Bank'}</dt>
                  <dd className="font-medium text-white">{info.bankName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-content-secondary">{vi ? 'Số tài khoản' : 'Account'}</dt>
                  <dd className="flex items-center gap-2 font-mono text-white">
                    {info.bankAccount}
                    <button
                      type="button"
                      onClick={() => void copyAccount(info.bankAccount)}
                      aria-label={vi ? 'Sao chép số tài khoản' : 'Copy account number'}
                      title={vi ? 'Sao chép số tài khoản' : 'Copy account number'}
                      className="tap-44 inline-flex items-center justify-center rounded-lg border border-zinc-700 text-zinc-300 hover:text-white"
                    >
                      {copied ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-content-secondary">{vi ? 'Nội dung' : 'Note'}</dt>
                  <dd className="break-words text-right font-medium text-white">{note}</dd>
                </div>
              </dl>
              <p role="status" className="sr-only">
                {copied ? (vi ? 'Đã sao chép số tài khoản' : 'Account number copied') : ''}
              </p>
            </>
          )}
        </section>

        <section aria-labelledby="nguoi-gop" className={card}>
          <h2 id="nguoi-gop" className="text-base font-bold text-white">
            {vi ? 'Người đã đóng góp' : 'Contributors'}
          </h2>
          <ContributorList vi={vi} />
        </section>

        <section aria-labelledby="gop-suc" className={card}>
          <h2 id="gop-suc" className="text-base font-bold text-white">
            {vi ? 'Góp sức, không cần tiền' : 'Help without money'}
          </h2>
          <p className="text-sm leading-relaxed text-content-secondary">
            {vi
              ? 'Báo một lỗi, góp ý một bài học khó hiểu, hay giới thiệu cho một người đang cần học đều giúp dự án tốt hơn.'
              : 'Reporting a mistake, commenting on a confusing lesson, or telling someone who wants to learn all make the project better.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link to="/trang-ca-nhan" className={buttonClass({ variant: 'outline' })}>
              <MessageSquareHeart className="h-4 w-4" aria-hidden="true" />
              {vi ? 'Góp ý ở trang cá nhân' : 'Send feedback from your profile'}
            </Link>
            <Link to="/gioi-thieu" className={buttonClass({ variant: 'outline' })}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              {vi ? 'Về dự án' : 'About the project'}
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
