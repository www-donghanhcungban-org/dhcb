// apps/dhcb/src/components/Home/HomeAiBriefingCard.tsx — Thẻ "Bạn Đồng Hành AI" mở đầu trang chủ:
// lời chào + bản tin ngắn (giọng Companion). Việc học ở TodayCard.
//
// [S06-2, 2026-09-16] Thẻ này KHÔNG còn quyết định việc học. Trước đây nó tự dựng "Kế hoạch hôm
// nay" từ tín hiệu môn Tiếng Anh, nên người chỉ học Lập trình vẫn bị mời vào `/lo-trinh-hoc` —
// đúng cái "mặc định tiếng Anh" mà nền tảng cấm. Việc học nay ở `TodayCard` (một CTA, nguồn bằng
// chứng rõ, mọi môn). Ở đây chỉ còn giọng Companion: lời chào + bản tin.
// Đặc tả: docs/specs/2026-09-15-learning-ux-s06-hom-nay-hoc-tiep.md §④ AC-14, §7 Q5.
//
// [P0-2, 2026-09-17] Thay icon `Bot` (lucide) + thẻ xám bằng `CompanionAvatar`/`CompanionBubble`
// (packages/core-ui) và gộp thẻ "quay lại sau bỏ bẵng" (`Home.tsx` cũ, một `.glass` card riêng)
// vào dòng thứ hai của bong bóng + 2 link chữ nhỏ dưới bong bóng. Đặc tả:
// docs/specs/2026-09-17-redesign-trang-chu-thi-hanh.md §P0-2.
import { useState, useEffect } from 'react'
import { CompanionAvatar, type CompanionMood } from '@dhcb/core-ui/CompanionAvatar'
import { CompanionBubble } from '@dhcb/core-ui/CompanionBubble'
import { fetchProactiveBriefing } from '../../lib/proactiveBriefingApi'
import { speak } from '../../lib/tts'
import { loiChaoTheoGio, cauQuayLai } from '../../prompts/companionVoice'
import type { ProactiveBriefing } from '@dhcb/core-contracts/proactiveBriefing'

/** Nội dung luồng "quay lại sau khi bỏ bẵng" — gộp vào bong bóng Companion (P0-2), không còn
 *  là card riêng. `reviewLabel` là `null` khi không có thẻ SRS nào tới hạn (không hiện link đó). */
export interface HomeComeback {
  daysAway: number
  reviewLabel: string | null
  onReview: () => void
  learnLabel: string
  onLearnNew: () => void
  onDismiss: () => void
}

interface Props {
  isDesktop: boolean
  userName?: string
  dailyLearned?: number
  dailyMax?: number
  /**
   * Dòng "Hôm nay đã học x/y từ" là kế toán của RIÊNG môn Tiếng Anh (`getDailyLearned`), nên chỉ
   * hiện khi người học thật sự đang học môn đó — hiện với người chỉ học Lập trình chính là mặc
   * định tiếng Anh trá hình (§7 Q5).
   */
  showDailyWords?: boolean
  /** Reserve khung comeback từ render đầu khi Home đã thấy bằng chứng English đồng bộ. */
  reserveComeback?: boolean
  /** Có mặt khi người dùng đã vắng ≥3 ngày (`shouldShowComeback`) — xem `lib/comeback.ts`. */
  comeback?: HomeComeback
}

const FALLBACK_SUMMARY = 'Việc nên làm trước nằm ngay bên dưới.'
// Chuỗi đầy đủ (không ghép động) để Tailwind quét được class.
const COMEBACK_MOBILE_RESERVE = 'min-h-[287px] min-[340px]:min-h-[242px] min-[360px]:min-h-[219px]'

export default function HomeAiBriefingCard({
  isDesktop,
  userName,
  dailyLearned = 0,
  dailyMax = 20,
  showDailyWords = false,
  reserveComeback = false,
  comeback,
}: Props) {
  const [briefing, setBriefing] = useState<ProactiveBriefing | null>(null)
  const [loading, setLoading] = useState(true)

  const greeting = loiChaoTheoGio(new Date().getHours(), userName)

  useEffect(() => {
    let isMounted = true
    fetchProactiveBriefing()
      .then((data) => {
        if (isMounted) setBriefing(data)
      })
      .catch(() => {
        if (isMounted) setBriefing(null)
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [])

  const summary = briefing?.summary ?? FALLBACK_SUMMARY
  const insight = briefing?.insights?.[0]
  const mood: CompanionMood = loading ? 'thinking' : comeback ? 'hasNote' : 'idle'

  return (
    <section
      aria-label="Bạn Đồng Hành AI chào và đề xuất"
      className="rounded-2xl border border-line-subtle bg-surface-card p-4 sm:p-6 animate-fade-up motion-reduce:animate-none"
    >
      <div className="flex items-center gap-3">
        <CompanionAvatar mood={mood} size={isDesktop ? 48 : 32} />
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
            Bạn Đồng Hành AI
          </h2>
          <p className="text-sm text-content-secondary mt-0.5 wrap-anywhere">{greeting}</p>
        </div>
      </div>

      {/* Mobile normal/error = 80px (bubble hai dòng = 79.5px). Desktop dự trữ 98px
          cho insight có thể đến sau request, để thẻ Hôm nay không bị đẩy xuống khi
          bản tin tải xong. Comeback desktop = 173px: lead hai dòng + detail hai dòng + hàng
          action 44px. Comeback MOBILE: bong bóng comeback có HAI nút icon 44px (🔊 + ✕) nên cột
          chữ hẹp, số dòng tăng theo bề rộng — đo thật: ≥360px cao 219px (3+3 dòng), 340–359px
          241px, <340px 287px. Sàn đặt theo đúng ba bậc đó; một sàn chung 219px để 320px thiếu
          68px, CLS 0,072–0,084 sát ngưỡng (xem docs/changelog/0433-*.md). Các sàn giữ loading → loaded/error ổn định; nội dung API
          dài hơn vẫn được phép nở tự nhiên, không bị clamp. */}
      <div
        className={`${isDesktop ? 'mt-4' : 'mt-3'} ${reserveComeback ? (isDesktop ? 'min-h-[173px]' : COMEBACK_MOBILE_RESERVE) : isDesktop ? 'min-h-[98px]' : 'min-h-[80px]'}`}
      >
        {loading ? (
          <div aria-live="polite" className="space-y-2" aria-label="Đang tải bản tin">
            <div className="h-3.5 rounded bg-zinc-800 animate-pulse motion-reduce:animate-none w-11/12" />
            <div className="h-3.5 rounded bg-zinc-800 animate-pulse motion-reduce:animate-none w-2/3" />
          </div>
        ) : (
          <CompanionBubble
            variant="home"
            lead={summary}
            detail={comeback ? cauQuayLai(comeback.daysAway) : undefined}
            onSpeak={() => void speak(summary, 'vi-VN')}
            onDismiss={comeback?.onDismiss}
          >
            {isDesktop && insight && (
              <span className="text-sm text-content-secondary">{insight}</span>
            )}
            {comeback && (
              <>
                {comeback.reviewLabel && (
                  <button
                    type="button"
                    onClick={comeback.onReview}
                    className="tap-44-y text-sm font-medium text-warm-700 hover:underline"
                  >
                    {comeback.reviewLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={comeback.onLearnNew}
                  className="tap-44-y text-sm font-medium text-warm-700 hover:underline"
                >
                  {comeback.learnLabel}
                </button>
              </>
            )}
          </CompanionBubble>
        )}
      </div>

      <div className="mt-3 border-t border-line-subtle pt-3 text-sm text-content-secondary">
        {showDailyWords ? (
          <span>
            Hôm nay đã học{' '}
            <strong className="text-zinc-200 font-semibold">
              {dailyLearned}/{dailyMax}
            </strong>{' '}
            từ
          </span>
        ) : (
          <span>Tiến độ của bạn được lưu theo từng môn</span>
        )}
      </div>
    </section>
  )
}
