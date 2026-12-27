// src/lib/planFeatures.ts — Đọc ma trận "tính năng nào bật cho gói nào" từ server
// (/api/plan-features, public, admin chỉnh qua tab "Tính năng theo gói" trong /admin). Cùng
// pattern với src/lib/appSettings.ts: hydrate ngay từ localStorage, refresh ở App.tsx.
import * as z from 'zod/mini'

const catalogItem = z.object({
  key: z.string(),
  label: z.string(),
  description: z.nullable(z.string()),
  sortOrder: z.int(),
})
const matrixSchema = z.object({
  catalog: z.array(catalogItem),
  flags: z.record(
    z.string(),
    z.strictObject({ free: z.boolean(), vip: z.boolean(), pro: z.optional(z.boolean()) }),
  ),
  updatedAt: z.iso.datetime(),
})
export type FeatureCatalogItem = z.infer<typeof catalogItem>
export type PlanFeatureMatrix = z.infer<typeof matrixSchema>

const DEFAULT_MATRIX: PlanFeatureMatrix = {
  catalog: [],
  flags: {},
  updatedAt: '1970-01-01T00:00:00.000Z',
}

const CACHE_KEY = 'plan_features_cache'

function loadFromLocalStorage(): PlanFeatureMatrix | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    return matrixSchema.safeParse(JSON.parse(raw)).data ?? null
  } catch {
    return null
  }
}

let current: PlanFeatureMatrix = loadFromLocalStorage() ?? DEFAULT_MATRIX

export function getPlanFeatureMatrix(): PlanFeatureMatrix {
  return current
}

/**
 * Tính năng không còn phân theo gói: chỉ tắt khi admin tắt ở MỌI gói. Không đọc riêng dòng `free`, vì
 * CSDL đang chạy còn chat, luyện nói, hội thoại và đóng vai "free tắt" từ thời bán gói.
 * Fail-open: chưa tải được ma trận (mới mở app, mất mạng) thì coi như BẬT.
 */
export function isFeatureOnForAnyPlan(featureKey: string): boolean {
  const flags = current.flags[featureKey]
  return !flags || flags.free || flags.vip
}

export async function refreshPlanFeatures(): Promise<void> {
  try {
    const res = await fetch('/api/plan-features', {
      headers: { 'If-None-Match': `"${current.updatedAt}"` },
    })
    if (res.status === 304) return
    if (!res.ok) return
    const { data } = matrixSchema.safeParse(await res.json())
    if (!data) return
    current = data
    localStorage.setItem(CACHE_KEY, JSON.stringify(data))
  } catch {
    /* giữ nguyên cache/mặc định hiện có */
  }
}
