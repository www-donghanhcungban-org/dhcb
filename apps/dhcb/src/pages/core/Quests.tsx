// src/pages/Quests.tsx — Trang "Nhiệm vụ" đầy đủ (streak/thi cấp CEFR/chia sẻ/mời bạn), dùng
// chung nội dung nhiệm vụ với khối mở-ngay trong Hồ sơ qua QuestsPanel.tsx.
import Layout from '../../components/Layout'
import ReferralSection from '../../components/ReferralSection'
import QuestsPanel from '../../components/QuestsPanel'
import { usePageTitle } from '../../lib/usePageTitle'
import { useAuth } from '../../context/useAuth'
import { useLang } from '../../context/useLang'
import { PageShell } from '@core/PageShell'

export default function Quests() {
  const { lang } = useLang()
  const isA = lang === 'vi'
  const { user } = useAuth()

  usePageTitle('Nhiệm vụ | Đồng Hành Cùng Bạn')

  return (
    <div className="min-h-dvh bg-zinc-950">
      <Layout title={isA ? 'Nhiệm vụ' : 'Quests'} />
      {/* [2026-09-02, đợt 4 thiết kế lại desktop] Trang danh sách → width="standard". */}
      <PageShell width="standard" baseWidth="max-w-2xl" className="space-y-4">
        <h1 tabIndex={-1} className="sr-only focus:outline-none">
          {isA ? 'Nhiệm vụ' : 'Quests'}
        </h1>

        <QuestsPanel isA={isA} userId={user?.id} />

        <ReferralSection isA={isA} />
      </PageShell>
    </div>
  )
}
