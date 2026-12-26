import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Sliders,
  ShieldCheck,
  BarChart3,
  Activity,
  ToggleRight,
  ChevronDown,
  Database,
} from 'lucide-react'
import Layout from '../../components/Layout'
import { MAIN_CONTENT_ID } from '@core/PageShell'
import { usePageTitle } from '../../lib/usePageTitle'
import AdminUsersPanel from '../../components/admin/AdminUsersPanel'
import AdminLimitsPanel from '../../components/admin/AdminLimitsPanel'
import AdminPlanFeaturesPanel from '../../components/admin/AdminPlanFeaturesPanel'
import AdminAnalyticsPanel from '../../components/admin/AdminAnalyticsPanel'
import AdminIntakePanel from '../../components/admin/AdminIntakePanel'
import AdminUsagePanel from '../../components/admin/AdminUsagePanel'
import AdminPaymentsPanel from '../../components/admin/AdminPaymentsPanel'
import AdminDonationsPanel from '../../components/admin/AdminDonationsPanel'
import AdminSystemControlPanel from '../../components/admin/AdminSystemControlPanel'
import AdminReservedNamesPanel from '../../components/admin/AdminReservedNamesPanel'
import AdminFeedbackPanel from '../../components/admin/AdminFeedbackPanel'
import AdminTtsCachePanel from '../../components/admin/AdminTtsCachePanel'
import AdminFeatureStatusPanel from '../../components/admin/AdminFeatureStatusPanel'

type TabKey = 'usage' | 'limits' | 'plan-features' | 'grant-plan' | 'analytics' | 'tts-cache'

const TABS: { key: TabKey; label: string; icon: typeof Sliders }[] = [
  { key: 'usage', label: 'Sử dụng, chi phí & Vận hành', icon: Activity },
  { key: 'limits', label: 'Cầu dao AI & bảng xếp hạng', icon: Sliders },
  { key: 'plan-features', label: 'Bật tắt tính năng', icon: ToggleRight },
  { key: 'grant-plan', label: 'Người dùng, Thanh toán & Từ cấm', icon: ShieldCheck },
  { key: 'analytics', label: 'Analytics & Phản hồi AI', icon: BarChart3 },
  { key: 'tts-cache', label: 'Cache TTS & R2', icon: Database },
]

function AdminPanel({ tabKey }: { tabKey: TabKey }) {
  switch (tabKey) {
    case 'usage':
      return (
        <>
          <AdminUsagePanel />
          <AdminFeatureStatusPanel />
          <AdminSystemControlPanel />
        </>
      )
    case 'limits':
      return <AdminLimitsPanel />
    case 'plan-features':
      return <AdminPlanFeaturesPanel />
    case 'grant-plan':
      return (
        <>
          <AdminPaymentsPanel />
          <AdminDonationsPanel />
          <AdminUsersPanel />
          <AdminReservedNamesPanel />
        </>
      )
    case 'analytics':
      return (
        <>
          <AdminAnalyticsPanel />
          <AdminIntakePanel />
          <AdminFeedbackPanel />
        </>
      )
    case 'tts-cache':
      return <AdminTtsCachePanel />
  }
}

export default function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [openKey, setOpenKey] = useState<TabKey | null>(
    TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : 'usage',
  )

  usePageTitle('Quản trị | Đồng Hành Cùng Bạn')

  const toggle = (key: TabKey) => {
    const next = openKey === key ? null : key
    setOpenKey(next)
    setSearchParams(next ? { tab: next } : {}, { replace: true })
  }

  return (
    <div className="min-h-dvh bg-zinc-950">
      <Layout title="Quản trị hệ thống" />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="focus:outline-none max-w-3xl mx-auto px-4 pt-6 pb-[calc(1.5rem+var(--bnav-h))]"
      >
        <h1 tabIndex={-1} className="sr-only focus:outline-none">
          Quản trị hệ thống
        </h1>

        <div className="space-y-3">
          {TABS.map(({ key, label, icon: Icon }) => {
            const isOpen = openKey === key
            return (
              <div
                key={key}
                className="rounded-2xl border border-zinc-800/80 bg-zinc-900/60 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggle(key)}
                  aria-expanded={isOpen}
                  className="tap-44 w-full flex items-center gap-3 px-4 py-3.5 text-left transition hover:bg-zinc-800/40"
                >
                  <Icon className="w-4 h-4 shrink-0 text-accent-400" />
                  <span className="flex-1 text-sm font-semibold text-white">{label}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-zinc-400 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pt-1 border-t border-zinc-800/80 space-y-4">
                    <AdminPanel tabKey={key} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </main>
    </div>
  )
}
