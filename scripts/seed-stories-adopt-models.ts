// scripts/seed-stories-adopt-models.ts
// Ghi sổ model cho các truyện ĐÃ seed dở từ trước (trước khi có sổ `.seed-story-models.json`), theo luật chủ dự án
// chốt 2026-12-14: "trộn thì ghi đè theo model ĐẦU TIÊN" — model của câu CŨ NHẤT là chủ truyện; các câu do model
// khác tạo được đưa vào `redo` để lần chạy sau của đúng model chủ ghi đè lại (seed-stories-gemini-tts.ts).
// tts_cache không lưu tên model nên model được suy từ THỜI ĐIỂM tạo (created_at) theo các mốc bạn khai:
//   --windows='gemini-2.5-flash-preview-tts<2026-12-01;gemini-3.8-flash-tts<2026-12-14T14:34:00Z;gemini-3.1-flash-tts-preview'
//   (mỗi mục `model<mốc-ISO`, mục cuối chỉ có tên model; sắp theo thời gian tăng dần.)
// Mặc định CHỈ ĐỌC và in báo cáo; thêm --apply mới ghi sổ (không đụng audio/DB).
//
// Chạy: npx tsx scripts/seed-stories-adopt-models.ts --windows='...' [--apply]

import * as crypto from 'node:crypto'
import * as dotenv from 'dotenv'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { VOICE_VERSION } from '@dhcb/core-ai/googleTts'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { STORY_KIND_VOICE } from '../apps/dhcb/src/lib/stories.ts'
import {
  claimStory,
  inferFirstModelPlan,
  loadManifest,
  parseWindows,
  saveManifest,
} from './lib/storyModelManifest.ts'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: path.join(PROJECT_ROOT, '.env') })

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const MANIFEST_FILE =
  process.env.SEED_STORY_MODELS_FILE?.trim() || path.join(PROJECT_ROOT, '.seed-story-models.json')

function hashText(text: string, lang: string, voice: string): string {
  return crypto
    .createHash('sha256')
    .update(text + lang + voice + VOICE_VERSION)
    .digest('hex')
    .slice(0, 32)
}

async function main(): Promise<void> {
  const raw = args.find((a) => a.startsWith('--windows='))?.slice('--windows='.length)
  if (!raw) {
    console.error('❌ Thiếu --windows=... (xem ghi chú đầu file)')
    process.exit(1)
  }
  const windows = parseWindows(raw)
  const dir = path.join(PROJECT_ROOT, 'apps/dhcb/public/data/stories')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json')
  const pool = getPgPool()
  let manifest = loadManifest(MANIFEST_FILE)
  let adopted = 0
  let redoTotal = 0

  for (const file of files) {
    if (manifest.stories[file]) continue // đã có chủ
    const story = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      kind: keyof typeof STORY_KIND_VOICE
      lines: { en: string; vi: string }[]
      moralEn?: string
      moralVi?: string
    }
    const voice = STORY_KIND_VOICE[story.kind]
    const items: [string, string][] = []
    for (const l of story.lines) items.push([l.en, 'en-US'], [l.vi, 'vi-VN'])
    if (story.moralEn) items.push([story.moralEn, 'en-US'])
    if (story.moralVi) items.push([story.moralVi, 'vi-VN'])
    const hashes = items.map(([t, l]) => hashText(t, l, voice))
    const { rows } = await pool.query<{ hash: string; created_at: Date }>(
      'select hash, created_at from public.tts_cache where hash = any($1)',
      [hashes],
    )
    const plan = inferFirstModelPlan(
      rows.map((r) => ({ hash: r.hash, createdAt: r.created_at })),
      windows,
    )
    if (!plan) continue
    adopted++
    redoTotal += plan.redo.length
    console.log(
      `${file}: ${rows.length}/${items.length} câu → chủ ${plan.model}` +
        (plan.redo.length > 0 ? `, ghi đè ${plan.redo.length} câu do model khác tạo` : ''),
    )
    manifest = claimStory(manifest, file, plan.model, plan.redo)
  }

  console.log(`\nTổng: ${adopted} truyện có chủ, ${redoTotal} câu cần ghi đè.`)
  if (APPLY) {
    saveManifest(MANIFEST_FILE, manifest)
    console.log(`💾 Đã ghi ${MANIFEST_FILE}`)
  } else {
    console.log('(chỉ đọc — thêm --apply để ghi sổ)')
  }
  await pool.end()
}

main().catch((err) => {
  console.error('❌', err)
  process.exit(1)
})
