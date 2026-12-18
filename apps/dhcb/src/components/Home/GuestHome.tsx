// apps/dhcb/src/components/Home/GuestHome.tsx — Trang chủ cho KHÁCH VÃNG LAI (chưa đăng nhập).
//
// Đặc tả: docs/specs/2026-09-17-redesign-trang-chu-thi-hanh.md §P0-3.
//
// Khác trang chủ người đã đăng nhập: khách CHƯA có "Hôm nay"/streak/lịch sử — mọi thứ đó cần một
// tài khoản để tính. Thay vào đó, khách cần ĐÚNG BA điều để bắt đầu học trong vài giây:
//  1. Companion tự giới thiệu (chuỗi tĩnh, không gọi API — khách chưa có gì để cá nhân hoá).
//  2. ĐÚNG MỘT CTA dẫn tới `/bat-dau` (luồng "Bắt đầu theo ý định" — S05, không đụng ở đây).
//  3. Dải môn để khách muốn xem trước một môn cụ thể vẫn bấm được, + trụ Ghi chú.
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { CompanionAvatar } from '@core/CompanionAvatar'
import { CompanionBubble } from '@core/CompanionBubble'
import { buttonVariantClass } from '@core/buttonStyles'
import { SUBJECT_ENTRIES } from '@dhcb/core-learner/subjectEntry'
import { track } from '../../lib/analytics'

// Chuỗi tĩnh — hợp đồng dữ liệu §③ của spec, KHÔNG được đổi chữ ngoài chủ đích (không có
// snapshot riêng cho lát này, nhưng vẫn giữ nguyên như spec đã chốt).
const GUEST_LEAD = 'Học điều bạn muốn. Hiểu điều bạn học.'
const GUEST_DETAIL =
  'Mình là Bạn Đồng Hành — hỗ trợ bạn học hỏi, thực hành và từng bước tự học tốt hơn.'

function handleStartClick() {
  track('cta_click', { refCode: 'guest_home_start' })
}

export default function GuestHome() {
  return (
    <div className="space-y-5">
      <h1 className="sr-only">Trang chủ</h1>

      <div className="grid items-center gap-5 rounded-3xl border border-warm-100 bg-warm-50 p-4 sm:p-6 xl:grid-cols-[1fr_22rem] xl:gap-10 xl:p-8">
        <div className="flex min-w-0 flex-col items-center gap-3 text-center sm:flex-row sm:items-start sm:text-left">
          <CompanionAvatar mood="idle" decorative />
          <CompanionBubble variant="guest" lead={GUEST_LEAD} detail={GUEST_DETAIL} />
        </div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <Link
            to="/bat-dau"
            onClick={handleStartClick}
            className={`${buttonVariantClass('primary')} flex min-h-12 w-full max-w-sm items-center justify-center rounded-xl px-3 py-2 font-semibold text-balance transition-colors`}
          >
            Bắt đầu — chọn việc đầu tiên
          </Link>
          <p className="text-sm text-content-secondary">
            Không cần tài khoản. Trải nghiệm AI trong hạn mức miễn phí.
          </p>
          {/* [U9b, audit 2026-09-30 mục 8] Người cũ đổi máy cần một lối đăng nhập BẰNG CHỮ — trước
            đây chỉ có nút tròn chữ cái đầu ở header, phải đoán. Liên kết chữ, không phải nút
            chính thứ hai: CTA "Bắt đầu" vẫn là nút chính duy nhất (AC-2). */}
          <p className="text-sm text-content-secondary">
            Đã có tài khoản?{' '}
            <Link
              to="/login"
              className="tap-44 inline-flex items-center font-semibold text-content underline underline-offset-2 hover:no-underline"
            >
              Đăng nhập
            </Link>
          </p>
        </div>
      </div>
      <section aria-labelledby="guest-home-subjects-heading">
        <h2 id="guest-home-subjects-heading" className="t-h3 text-content mb-3">
          Bộ môn & không gian
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {SUBJECT_ENTRIES.map((entry) => (
            <li key={entry.id}>
              <Link
                to={entry.ctaPath}
                className="tap-44 flex h-full items-center justify-between gap-2 rounded-2xl border border-line-subtle bg-surface-card p-4 font-semibold text-content transition hover:border-accent-500"
              >
                {entry.label}
                {entry.status === 'preview' ? ' · Xem trước' : ''}
                <ChevronRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-content-secondary"
                />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Link
            to="/ghi-chu"
            className="tap-44 px-4 py-2 text-sm font-semibold text-content hover:underline"
          >
            Ghi chú
            <span className="block font-normal text-content-secondary">
              Giữ lại câu hỏi, ý tưởng và việc đang học · Cần tài khoản
            </span>
          </Link>
          <Link
            to="/uu-dai"
            className="tap-44 px-4 py-2 text-sm font-semibold text-content hover:underline"
          >
            Ưu đãi công nghệ
            <span className="block font-normal text-content-secondary">
              Gói miễn phí, phần mềm và tín dụng đám mây
            </span>
          </Link>
        </div>
      </section>
      <section
        aria-labelledby="guest-learning-benefits"
        className="border-t border-line-subtle pt-5 space-y-2"
      >
        <h2 id="guest-learning-benefits" className="text-base font-bold text-content">
          Không chỉ học thêm — học tốt hơn
        </h2>
        <p className="read-measure text-sm leading-relaxed text-content-secondary">
          Chọn một việc để bắt đầu, tìm hiểu cách làm, thực hành và ôn lại điều cần củng cố. AI hỗ
          trợ giải thích và phản hồi; bạn vẫn là người suy nghĩ và quyết định.
        </p>
        <Link
          to="/gioi-thieu"
          className="tap-44 inline-flex items-center text-sm font-semibold text-content underline underline-offset-2"
        >
          Tìm hiểu cách Đồng Hành hỗ trợ việc học
        </Link>
      </section>
    </div>
  )
}
