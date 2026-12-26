// Tab "Người dùng, Thanh toán & Từ cấm" — ẩn hoặc hiện lại khoản đóng góp trong danh sách công khai.
import { useState } from 'react'
import { getAuthHeader } from '@core/authHeader'
import { buttonClass } from '@core/buttonStyles'
import { useToast } from '@core/ToastProvider'
import { AdminDonationsSchema, type AdminDonation } from '@dhcb/core-contracts/donation'
import LoadError from '../LoadError'
import { useAsyncLoad } from '../../lib/useAsyncLoad'
import { thongDiepLoiQuanTri } from '../../lib/friendlyError'

async function fetchDonations() {
  const res = await fetch('/api/admin-donations', { headers: await getAuthHeader() })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return AdminDonationsSchema.parse(await res.json()).donations
}

export default function AdminDonationsPanel() {
  const toast = useToast()
  const [saving, setSaving] = useState<string | null>(null)
  const { state, retry } = useAsyncLoad(fetchDonations, {
    lang: 'vi',
    errorMessage: 'Không tải được danh sách đóng góp.',
  })

  async function toggle(item: AdminDonation) {
    setSaving(item.id)
    try {
      const res = await fetch('/api/admin-donations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeader()) },
        body: JSON.stringify({ id: item.id, hidden: !item.hidden }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      retry()
    } catch (err) {
      toast.error(thongDiepLoiQuanTri(err, 'Không đổi được trạng thái'))
    } finally {
      setSaving(null)
    }
  }

  return (
    <section className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 space-y-3 text-sm">
      <p className="font-semibold text-white">Danh sách đóng góp công khai</p>
      {state.status === 'error' ? (
        <LoadError message={state.message} onRetry={retry} lang="vi" />
      ) : state.status !== 'ready' ? (
        <p className="text-zinc-400">Đang tải...</p>
      ) : state.data.length === 0 ? (
        <p className="text-zinc-400">Chưa có khoản nào.</p>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {state.data.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2">
              <span className="text-zinc-300">
                {item.name ?? 'Ẩn danh'} · {item.amountVnd.toLocaleString('vi-VN')}đ · {item.date}
                {item.hidden ? ' · đang ẩn' : ''}
              </span>
              <button
                type="button"
                disabled={saving === item.id}
                onClick={() => void toggle(item)}
                className={buttonClass({ variant: 'outline' })}
              >
                {item.hidden ? 'Hiện lại' : 'Ẩn'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
