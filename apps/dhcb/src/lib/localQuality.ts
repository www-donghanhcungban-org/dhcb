import * as z from 'zod/mini'
import { isGuestId } from '@core/guestId'
import { sessionEpoch } from '@core/sessionEpoch'
import { version } from '../../../../package.json'

const count = z.int().check(z.nonnegative())
const row = z.strictObject({
  day: z.iso.date(),
  version: z.string().check(z.regex(/^\d+\.\d+\.\d+$/)),
  feature: z.literal('progressDownload'),
  success: count,
  error: count,
  empty: count,
  under500ms: count,
  under2s: count,
  from2s: count,
})
const journal = z.strictObject({ enabled: z.boolean(), revision: count, rows: z.array(row) })
type Journal = z.infer<typeof journal>
type Result = 'success' | 'error' | 'empty'
export const qualityChange = 'dhcb:quality-change'
const failures = new Set<string>()

// Mã tài khoản chỉ phân vùng khóa lưu trên máy, không nằm trong số liệu hoặc tệp xuất.
function key(uid: string) {
  if (!uid.trim() || isGuestId(uid)) throw Error('SCOPE')
  return 'dhcb_quality_v1_' + uid
}
export function isQualityStorageChange(uid: string, event: StorageEvent) {
  return event.key === null || event.key === key(uid)
}

export function readQuality(uid: string): Journal | null {
  try {
    const raw = localStorage.getItem(key(uid))
    return raw === null ? { enabled: true, revision: 0, rows: [] } : journal.parse(JSON.parse(raw))
  } catch {
    return null
  }
}
export function qualityFull(uid: string) {
  return failures.has(uid)
}

async function update(uid: string, change: (data: Journal) => boolean) {
  try {
    const storageKey = key(uid)
    const apply = () => {
      const data = readQuality(uid)
      if (!data) throw Error('STORAGE')
      if (!change(data)) return
      // Dựng bản ghi từ các trường đã kiểm tra, không ghi lại nguyên đối tượng đọc từ bộ nhớ.
      const { enabled, revision, rows } = journal.parse(data)
      const snapshot: Journal = {
        enabled: enabled === true,
        revision: Number(revision),
        rows: rows.map((r) => ({
          feature: 'progressDownload',
          day: new Date(r.day).toISOString().slice(0, 10),
          version: r.version.split('.').map(Number).join('.'),
          success: Number(r.success),
          error: Number(r.error),
          empty: Number(r.empty),
          under500ms: Number(r.under500ms),
          under2s: Number(r.under2s),
          from2s: Number(r.from2s),
        })),
      }
      localStorage.setItem(storageKey, JSON.stringify(snapshot))
      failures.delete(uid)
      window.dispatchEvent(new Event(qualityChange))
    }
    if (navigator.locks) await navigator.locks.request(storageKey, apply)
    else apply()
    return true
  } catch {
    failures.add(uid)
    window.dispatchEvent(new Event(qualityChange))
    return false
  }
}

export function configureQuality(uid: string, action: 'enable' | 'disable' | 'clear') {
  return update(uid, (data) => {
    if (action === 'clear') data.rows = []
    else data.enabled = action === 'enable'
    // Không cho lượt tải bắt đầu trước khi xóa hoặc tắt ghi lại kết quả.
    data.revision++
    return true
  })
}

export function measureProgressDownload(uid: string) {
  const initial = readQuality(uid)
  if (!initial?.enabled || failures.has(uid)) return
  const start = performance.now()
  const epoch = sessionEpoch()
  return (result: Result) => {
    const ms = performance.now() - start
    const day = new Date().toISOString().slice(0, 10)
    return update(uid, (data) => {
      if (epoch !== sessionEpoch() || !data.enabled || data.revision !== initial.revision)
        return false
      let bucket = data.rows.find((r) => r.day === day && r.version === version)
      if (!bucket) {
        bucket = {
          day,
          version,
          feature: 'progressDownload',
          success: 0,
          error: 0,
          empty: 0,
          under500ms: 0,
          under2s: 0,
          from2s: 0,
        }
        data.rows.push(bucket)
      }
      bucket[result]++
      bucket[ms < 500 ? 'under500ms' : ms < 2000 ? 'under2s' : 'from2s']++
      return true
    })
  }
}
