// src/lib/appSettings.ts — Đọc cấu hình vận hành hiện hành từ server (/api/app-settings, công khai) lúc
// mở app. Hydrate đồng bộ từ localStorage rồi refreshAppSettings() cập nhật lại. Hình dạng dữ liệu =
// hợp đồng Zod dùng chung `@dhcb/core-contracts/appSettings`.
import { PublicAppSettingsSchema, type PublicAppSettings } from '@dhcb/core-contracts/appSettings'

export type AppSettings = PublicAppSettings

const DEFAULT_SETTINGS: AppSettings = {
  leaderboardEnabled: false,
  updatedAt: '1970-01-01T00:00:00.000Z',
}

const CACHE_KEY = 'app_settings_cache'

function loadFromLocalStorage(): AppSettings | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = PublicAppSettingsSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

let current: AppSettings = loadFromLocalStorage() ?? DEFAULT_SETTINGS
const listeners = new Set<() => void>()

export function subscribeAppSettings(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getAppSettings(): AppSettings {
  return current
}

export function isLeaderboardEnabled(): boolean {
  return current.leaderboardEnabled
}

// Gọi 1 lần lúc app khởi động (App.tsx) — public, không cần header đăng nhập.
//
// Gửi kèm If-None-Match: token (updatedAt) đang có trong cache — admin CHƯA đổi gì thì
// server trả 304 (rỗng), ta GIỮ NGUYÊN cache hiện có, không cần parse/ghi lại gì cả. Chỉ khi
// admin đã đổi (token khác) server mới trả body mới + token mới, lúc đó mới cập nhật cache.
// Lỗi mạng/server, hoặc body lệch hợp đồng, thì giữ nguyên giá trị cache/mặc định đang có —
// đây là số HIỂN THỊ, server luôn tự chặn theo cấu hình thật của nó.
export async function refreshAppSettings(): Promise<void> {
  try {
    const res = await fetch('/api/app-settings', {
      headers: { 'If-None-Match': `"${current.updatedAt}"` },
    })
    if (res.status === 304) return // Không đổi gì — cache hiện tại vẫn đúng, khỏi làm gì thêm
    if (!res.ok) return
    const parsed = PublicAppSettingsSchema.safeParse(await res.json())
    if (!parsed.success) {
      console.warn('[appSettings] /api/app-settings lệch hợp đồng → giữ giá trị cũ', parsed.error)
      return
    }
    current = parsed.data
    for (const listener of listeners) listener()
    localStorage.setItem(CACHE_KEY, JSON.stringify(parsed.data))
  } catch {
    /* giữ nguyên cache/mặc định hiện có */
  }
}
