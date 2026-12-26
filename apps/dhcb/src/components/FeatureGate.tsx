// src/components/FeatureGate.tsx — Bọc quanh 1 route, ẩn tính năng khi admin đã TẮT nó (ma trận đọc
// từ /api/plan-features, xem src/lib/planFeatures.ts). Đây là công tắc phía CLIENT cho trải nghiệm,
// không phải cơ chế chống gian lận: hạn mức AI luôn chặn ở server.
import { useNavigate } from 'react-router-dom'
import { Home, PowerOff } from 'lucide-react'
import { useLang } from '../context/useLang'
import { isFeatureOnForAnyPlan } from '../lib/planFeatures'
import { buttonClass } from '@core/buttonStyles'

export default function FeatureGate({
  featureKey,
  children,
}: {
  featureKey: string
  children: React.ReactNode
}) {
  const { lang } = useLang()
  const nav = useNavigate()
  const isVi = lang === 'vi'

  if (isFeatureOnForAnyPlan(featureKey)) return <>{children}</>

  return (
    <div className="min-h-dvh bg-zinc-950 flex items-center justify-center px-4">
      <div className="max-w-sm text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto">
          <PowerOff className="w-7 h-7 text-zinc-500" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-semibold text-white">
          {isVi ? 'Tính năng đang tạm tắt' : 'This feature is temporarily off'}
        </h1>
        <p className="text-sm text-zinc-400">
          {isVi
            ? 'Tiến độ học của bạn vẫn còn nguyên. Hãy quay lại sau.'
            : 'Your progress is safe. Please check back later.'}
        </p>
        <button type="button" onClick={() => nav('/')} className={buttonClass({ size: 'lg' })}>
          <Home className="w-4 h-4" aria-hidden="true" />
          {isVi ? 'Về trang chủ' : 'Go to home page'}
        </button>
      </div>
    </div>
  )
}
