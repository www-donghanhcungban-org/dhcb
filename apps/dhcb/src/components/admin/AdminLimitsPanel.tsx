// src/components/admin/AdminLimitsPanel.tsx — Tab "Cầu dao AI & bảng xếp hạng" trong /admin-s, nơi duy
// nhất gọi /api/admin-settings.
import { useEffect, useState } from 'react'
import { ShieldAlert, Loader2, Save } from 'lucide-react'
import { useToast } from '@core/ToastProvider'
import { getAuthHeader } from '@core/authHeader'
import { Button } from '@core/Button'
import { thongDiepLoiQuanTri } from '../../lib/friendlyError'

interface AppSettings {
  aiCircuitBreaker: boolean
  leaderboardEnabled: boolean
}

interface Props {
  // Cho component cha (AdminDashboard) biết trạng thái 403 để tự điều chỉnh UI khung ngoài nếu cần.
  onForbiddenChange?: (forbidden: boolean) => void
}

export default function AdminLimitsPanel({ onForbiddenChange }: Props) {
  const toast = useToast()
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [forbidden, setForbidden] = useState(false)

  useEffect(() => {
    ;(async () => {
      try {
        const headers = await getAuthHeader()
        const res = await fetch('/api/admin-settings', { headers })
        if (res.status === 403) {
          setForbidden(true)
          onForbiddenChange?.(true)
          return
        }
        if (!res.ok) throw new Error(`Lỗi ${res.status}`)
        const data = (await res.json()) as AppSettings
        setSettings(data)
      } catch (err) {
        toast.error(`Không tải được cấu hình: ${thongDiepLoiQuanTri(err)}`)
      } finally {
        setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSave() {
    if (!settings) return
    setSaving(true)
    try {
      const headers = await getAuthHeader()
      const res = await fetch('/api/admin-settings', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiCircuitBreaker: settings.aiCircuitBreaker,
          leaderboardEnabled: settings.leaderboardEnabled,
        }),
      })
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error ?? `Lỗi ${res.status}`)
      }
      const updated = (await res.json()) as AppSettings
      setSettings(updated)
      toast.success('Đã lưu cấu hình')
    } catch (err) {
      toast.error(`Lưu thất bại: ${thongDiepLoiQuanTri(err)}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {loading && (
        <div className="flex items-center justify-center py-16 text-zinc-400">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      )}

      {!loading && forbidden && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-5 flex items-center gap-3 text-red-300 theme-light:text-red-900">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <p className="text-sm">Bạn không có quyền truy cập trang này.</p>
        </div>
      )}

      {!loading && !forbidden && settings && (
        <>
          <section className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4">
            <p className="text-sm font-semibold text-red-200 theme-light:text-red-900 mb-1 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Cầu dao khẩn cấp — chặn toàn bộ AI
            </p>
            <p className="text-xs text-red-300 theme-light:text-red-900/80 mb-3">
              Bật khi phát hiện chi phí gọi AI bất thường (lỗi vòng lặp, spam) cần dừng ngay trong
              lúc điều tra — chặn TẤT CẢ lượt Chat/Viết/Nói/STT/Chấm phát âm của MỌI người dùng, kể
              cả khách. Nhớ tắt lại sau khi xử lý xong.
            </p>
            <label className="flex items-center gap-2 text-sm text-red-100 theme-light:text-red-900">
              <input
                type="checkbox"
                checked={settings.aiCircuitBreaker}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, aiCircuitBreaker: e.target.checked } : prev,
                  )
                }
              />
              Đang bật — chặn toàn bộ lượt gọi AI
            </label>
          </section>

          <section className="bg-zinc-900/80 border border-zinc-800/80 rounded-2xl p-4">
            <p className="text-sm font-semibold text-white mb-1">Bảng xếp hạng</p>
            <p className="text-xs text-zinc-400 mb-3">
              Đang TẮT mặc định (quyết định 2026-07-27): ở quy mô ít người dùng, bảng gần trống
              khiến người mới thấy app "vắng vẻ" và bỏ đi. Chỉ bật lại khi đã đủ đông người dùng
              hoạt động/tuần (tham khảo mốc ~200).
            </p>
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={settings.leaderboardEnabled}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, leaderboardEnabled: e.target.checked } : prev,
                  )
                }
              />
              Hiện bảng xếp hạng trong Challenge
            </label>
          </section>

          <Button type="button" onClick={handleSave} disabled={saving} fullWidth>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Lưu cấu hình
          </Button>
        </>
      )}
    </div>
  )
}
