// scripts/lib/storyModelManifest.ts
// Sổ "truyện nào do model TTS nào đọc" — để MỖI TRUYỆN chỉ dùng MỘT model từ đầu đến cuối (giọng thống
// nhất). Hash trong tts_cache KHÔNG chứa tên model nên DB không tự nhớ được; sổ này là nguồn duy nhất.
// Hàm thuần + đọc/ghi file nhỏ (ghi nguyên tử), test được không cần mạng.

import * as fs from 'node:fs'
import * as path from 'node:path'
import { z } from 'zod'

/** Một truyện: model đã nhận + danh sách hash câu CŨ cần đọc lại bằng model này (xem `redo`). */
const EntrySchema = z.object({
  model: z.string().min(1),
  /** Hash các câu đã có sẵn từ trước khi model này nhận truyện (có thể do model khác tạo): phải tạo lại. */
  redo: z.array(z.string()).default([]),
})
const ManifestSchema = z.object({
  version: z.literal(1),
  stories: z.record(z.string(), EntrySchema),
})

export type StoryEntry = z.infer<typeof EntrySchema>
export type StoryModelManifest = z.infer<typeof ManifestSchema>

export function emptyManifest(): StoryModelManifest {
  return { version: 1, stories: {} }
}

/** Đọc sổ; chưa có file = sổ rỗng. File hỏng/sai dạng → ném lỗi (không đoán, tránh trộn model âm thầm). */
export function loadManifest(file: string): StoryModelManifest {
  if (!fs.existsSync(file)) return emptyManifest()
  const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
  return ManifestSchema.parse(raw)
}

/** Ghi nguyên tử (file tạm rồi đổi tên) — chết giữa chừng không làm hỏng sổ. */
export function saveManifest(file: string, manifest: StoryModelManifest): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + '\n')
  fs.renameSync(tmp, file)
}

export type StoryOwner = 'mine' | 'other' | 'unclaimed'

/** Truyện đang thuộc ai so với model đang chạy. */
export function ownerOf(manifest: StoryModelManifest, storyId: string, model: string): StoryOwner {
  const entry = manifest.stories[storyId]
  if (!entry) return 'unclaimed'
  return entry.model === model ? 'mine' : 'other'
}

/**
 * Nhận truyện cho `model` (chỉ khi chưa ai nhận); `redo` = hash các câu đã có nhưng do model KHÁC tạo, phải
 * ghi đè lại bằng `model` (xem inferFirstModelPlan). Trả về sổ MỚI (không sửa sổ cũ).
 */
export function claimStory(
  manifest: StoryModelManifest,
  storyId: string,
  model: string,
  redo: string[] = [],
): StoryModelManifest {
  if (manifest.stories[storyId]) {
    throw new Error(`Truyện ${storyId} đã thuộc model ${manifest.stories[storyId].model}`)
  }
  return {
    ...manifest,
    stories: { ...manifest.stories, [storyId]: { model, redo: [...new Set(redo)] } },
  }
}

/** Một mốc thời gian: các câu tạo TRƯỚC `until` (và sau mốc trước) coi là do `model` đọc. */
export interface ModelWindow {
  model: string
  /** ISO; bỏ trống = mọi thời điểm sau mốc trước (model cuối cùng). */
  until?: string
}

export interface CachedRow {
  hash: string
  createdAt: Date
}

/** `a<2026-01-01;b<2026-02-01;c` → [{model:a,until},{model:b,until},{model:c}] */
export function parseWindows(raw: string): ModelWindow[] {
  const parts = raw
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
  const windows = parts.map((p, i) => {
    const [model, until] = p.split('<')
    if (!model) throw new Error(`Mốc không hợp lệ: "${p}"`)
    if (i < parts.length - 1) {
      if (!until || Number.isNaN(Date.parse(until))) throw new Error(`Thiếu/sai mốc ISO ở "${p}"`)
      return { model, until }
    }
    if (until !== undefined) throw new Error('Mục cuối chỉ có tên model (không có `<mốc`)')
    return { model }
  })
  if (windows.length === 0) throw new Error('Cần ít nhất một model trong --windows')
  return windows
}

/** Model đã tạo câu vào thời điểm `at`, theo các mốc đã sắp tăng dần. */
export function modelAt(windows: ModelWindow[], at: Date): string {
  for (const w of windows) {
    if (w.until === undefined || at.getTime() < Date.parse(w.until)) return w.model
  }
  throw new Error('Danh sách mốc model phải kết thúc bằng một model không có `until`')
}

/**
 * Truyện đã seed dở/trộn: model ĐẦU TIÊN = model của câu cũ nhất; mọi câu do model khác tạo phải ghi đè lại
 * (`redo`). Không có câu nào → null (chưa ai đụng tới, để model nào chạy trước nhận).
 */
export function inferFirstModelPlan(
  rows: CachedRow[],
  windows: ModelWindow[],
): { model: string; redo: string[] } | null {
  if (rows.length === 0) return null
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  const model = modelAt(windows, sorted[0]!.createdAt)
  const redo = sorted.filter((r) => modelAt(windows, r.createdAt) !== model).map((r) => r.hash)
  return { model, redo }
}

/** Câu này có phải câu cũ cần tạo lại không. */
export function needsRedo(manifest: StoryModelManifest, storyId: string, hash: string): boolean {
  return manifest.stories[storyId]?.redo.includes(hash) ?? false
}

/** Đánh dấu một câu đã tạo lại xong (bỏ khỏi `redo`). */
export function markRedone(
  manifest: StoryModelManifest,
  storyId: string,
  hash: string,
): StoryModelManifest {
  const entry = manifest.stories[storyId]
  if (!entry) return manifest
  return {
    ...manifest,
    stories: {
      ...manifest.stories,
      [storyId]: { ...entry, redo: entry.redo.filter((h) => h !== hash) },
    },
  }
}
