import { useEffect, useState } from 'react'
import {
  configureQuality,
  isQualityStorageChange,
  qualityChange,
  qualityFull,
  readQuality,
} from '../lib/localQuality'
import { isGuestId } from '@core/guestId'

export default function LocalQuality({ uid, isA }: { uid: string; isA: boolean }) {
  const t = (vi: string, en: string) => (isA ? vi : en)
  const [, refresh] = useState(0)
  const [preview, setPreview] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState<boolean>()
  useEffect(() => {
    if (!uid || isGuestId(uid)) return
    const reload = () => {
      refresh((n) => n + 1)
      setPreview(false)
      setConfirm(false)
    }
    window.addEventListener(qualityChange, reload)
    const storage = (event: StorageEvent) => {
      if (isQualityStorageChange(uid, event)) reload()
    }
    window.addEventListener('storage', storage)
    return () => {
      window.removeEventListener(qualityChange, reload)
      window.removeEventListener('storage', storage)
    }
  }, [uid])
  if (!uid || isGuestId(uid)) return null
  const data = readQuality(uid)
  const json = JSON.stringify(data?.rows ?? [], null, 2)
  const button = 'min-h-11 rounded-lg border border-zinc-500 px-3 font-semibold'
  function download() {
    if (JSON.stringify(readQuality(uid)?.rows, null, 2) !== json) {
      setPreview(false)
      return
    }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'dhcb-quality.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <details className="rounded-xl border border-zinc-600 bg-zinc-950 p-4 text-sm text-zinc-100">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">
        {t('Nhật ký chất lượng trên máy này', 'Quality log on this device')}
      </summary>
      <div className="space-y-3 pt-2">
        <p>
          {t(
            'Khi tải tiến độ học tập, ứng dụng chỉ ghi số lượt và khoảng thời gian tải vào nhật ký này. Nhật ký không chứa nội dung bài học, không gửi lên máy chủ và không tự hết hạn.',
            'This log records only counts and timing ranges for progress downloads. It contains no lesson content, stays on this device and does not expire.',
          )}
        </p>
        <p>
          {t(
            'Xóa dữ liệu trình duyệt có thể làm mất nhật ký. Tắt ghi vẫn giữ các số liệu cũ.',
            'Clearing browser data may erase this log. Turning recording off keeps previous entries.',
          )}
        </p>
        {!data || qualityFull(uid) ? (
          <p role="alert">
            {t(
              'Không ghi được nhật ký. Kiểm tra bộ nhớ trình duyệt hoặc tải về rồi xóa số liệu cũ.',
              'Cannot record locally. Check browser storage or download and clear existing entries.',
            )}
          </p>
        ) : null}
        {data && (
          <>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={pending ?? data.enabled}
                disabled={pending !== undefined}
                onChange={(event) => {
                  const enabled = event.target.checked
                  setPending(enabled)
                  void configureQuality(uid, enabled ? 'enable' : 'disable').finally(() =>
                    setPending(undefined),
                  )
                }}
              />
              {t('Ghi nhật ký trên máy này', 'Record on this device')}
            </label>
            {!data.rows.length ? (
              <p role="status">{t('Chưa có số liệu.', 'No entries yet.')}</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {data.rows
                    .slice()
                    .reverse()
                    .map((r) => (
                      <li key={r.day + r.version}>
                        <strong>
                          {r.day} UTC · v{r.version}
                        </strong>
                        <p>
                          {t('Thành công', 'Success')} {r.success} · {t('Lỗi', 'Errors')} {r.error}{' '}
                          · {t('Trống', 'Empty')} {r.empty}
                        </p>
                        <p>
                          {t('Dưới 0,5 giây', 'Under 0.5 s')} {r.under500ms} ·{' '}
                          {t('Từ 0,5 đến dưới 2 giây', '0.5 to under 2 s')} {r.under2s} ·{' '}
                          {t('Từ 2 giây', '2 s or more')} {r.from2s}
                        </p>
                      </li>
                    ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={button}
                    aria-expanded={preview}
                    onClick={() => setPreview(!preview)}
                  >
                    {t('Xem trước JSON', 'Preview JSON')}
                  </button>
                  <button type="button" className={button} onClick={() => setConfirm(true)}>
                    {t('Xóa nhật ký', 'Clear log')}
                  </button>
                </div>
                {preview && (
                  <>
                    <pre className="whitespace-pre-wrap break-all">{json}</pre>
                    <button type="button" className={button} onClick={download}>
                      {t('Tải nhật ký JSON', 'Download JSON log')}
                    </button>
                  </>
                )}
                {confirm && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} onClick={() => setConfirm(false)}>
                      {t('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      className={button}
                      onClick={() => void configureQuality(uid, 'clear')}
                    >
                      {t('Xác nhận xóa nhật ký', 'Confirm clearing log')}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </details>
  )
}
