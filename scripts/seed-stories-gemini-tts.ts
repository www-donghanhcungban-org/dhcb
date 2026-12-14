// scripts/seed-stories-gemini-tts.ts
// Seed TRƯỚC audio Gemini TTS cho toàn bộ truyện cổ tích/ngụ ngôn (public/data/stories/*.json)
// — mỗi lần đọc truyện KHÔNG cần chờ tạo audio động nữa (đã có sẵn trong tts_cache).
//
// Khác scripts/seed-all.ts (dùng cho Google Chirp3-HD/Studio): stories.ts giờ dùng giọng
// Gemini riêng (xem packages/core-ai/geminiTts.ts) — tách script riêng cho gọn, vì lược đồ
// hash/DB dùng CHUNG bảng tts_cache với các provider khác (chỉ khác hàm sinh audio).
//
// Chạy: npm run seed:stories:gemini
// Cờ:   --force   Tạo lại + ghi đè audio đã có sẵn trong cache.
//       --limit=N Chỉ seed N câu đầu tiên (debug nhanh).
//
// CHỐNG 429 (đo thật 2026-12-14, key gói miễn phí): hạn mức THẬT là 100 lệnh/NGÀY cho MỖI model
// (`GenerateRequestsPerDayPerProjectPerModel`, hồi ~08:00 UTC = nửa đêm giờ Thái Bình Dương) + giới hạn
// theo phút (~10 lệnh dồn dập là dính). Nghỉ vài phút KHÔNG cứu được 429 theo ngày. Nên:
//   --max-calls=N  (hoặc SEED_MAX_CALLS=N) Tối đa N lệnh gọi API thật mỗi lần chạy rồi dừng sạch; đặt
//                  dưới 100 (vd 95) và chạy 1 lần/ngày SAU giờ hồi. Câu cache HIT không tính.
//   SEED_MIN_INTERVAL_MS=7000  Giãn nhịp tối thiểu giữa 2 lệnh gọi (mặc định 7 s ≈ 8 lệnh/phút).
//   429 THEO NGÀY → dừng NGAY (không nghỉ/thử lại, không tốn thêm lệnh) và in thời gian Google báo hồi.
// Giới hạn tốc độ gọi API (đúc kết từ lần chạy thật 2026-08-06 trên VPS — gói Gemini API
// FREE báo lỗi 429 RESOURCE_EXHAUSTED chỉ sau ĐÚNG 4 lệnh gọi liên tiếp; Google không công bố
// số RPM chính xác cho model TTS preview, số liệu quan sát được là nguồn đáng tin nhất hiện
// có). Mặc định: cứ 3 lệnh gọi API THẬT (không tính câu cache HIT — câu đó không gọi Gemini)
// thì nghỉ 61 giây (61s thay vì 60s vì cửa sổ RPM đôi khi lệch vài trăm ms, chốt "61" cho
// chắc). Chỉnh qua biến môi trường nếu gói trả phí có hạn mức cao hơn:
//   SEED_BATCH_SIZE=3        Số lệnh gọi API liên tiếp trước khi nghỉ.
//   SEED_BATCH_PAUSE_MS=61000  Thời gian nghỉ (ms) sau mỗi đợt.
// Gặp 429 giữa chừng (batch chưa đủ ngưỡng nghỉ) → tự nghỉ NGAY 1 đợt rồi thử lại đúng câu đó
// 1 lần, không bỏ cuộc ngay để đỡ phải chạy lại cả danh sách.
//
// Quota THẬT (ngày/tháng, khác lệch nhịp RPM tạm thời) không tự hồi trong vài chục giây — nếu
// liên tiếp dính 429 dù đã nghỉ+thử lại (mặc định 2 câu liên tiếp, chỉnh qua
// SEED_MAX_CONSECUTIVE_QUOTA_FAILS) thì DỪNG HẲN thay vì cố chạy hết danh sách vô ích. Chạy
// xuyên ngày đêm ở free tier: cứ chạy lại lệnh này mỗi ngày (thủ công hoặc cron) — câu đã seed
// nằm trong tts_cache sẽ tự "skip", chỉ tốn API cho phần chưa xong.
//
// MỖI TRUYỆN CHỈ MỘT MODEL (giọng thống nhất từ đầu đến cuối): hash trong tts_cache không chứa tên model nên
// script ghi sổ `.seed-story-models.json` (đổi chỗ bằng SEED_STORY_MODELS_FILE): truyện được model đang chạy
// (GEMINI_TTS_MODEL) NHẬN ở câu đầu tiên tạo thành công và model đó đọc nốt qua các ngày; chạy bằng model KHÁC
// thì BỎ QUA cả truyện đó và sang truyện chưa ai nhận. Nhờ vậy xoay nhiều model (mỗi model một hạn mức miễn phí
// riêng) mà không trộn giọng trong một truyện. Truyện đã seed dở từ trước (chưa có trong sổ, có thể đã trộn
// model): mặc định chỉ đọc nốt phần thiếu; thêm `--redo-unrecorded` để NHẬN truyện đó và đọc LẠI các câu đã có
// bằng model hiện tại (tốn lệnh miễn phí, nhưng ra giọng đồng nhất).
//
// Truyện NGẮN được xếp seed TRƯỚC truyện dài (sắp xếp theo số câu tăng dần) — với hạn mức
// thấp thế này, 1 lần chạy khó seed hết ngay, nên ưu tiên seed XONG HẲN nhiều truyện ngắn
// thay vì seed dở dang 1 truyện dài.

import * as crypto from 'node:crypto'
import * as dotenv from 'dotenv'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { VOICE_VERSION } from '@dhcb/core-ai/googleTts'
import { encryptAudio } from '@dhcb/core-ai/ttsCrypto'
import { saveAudio } from '@dhcb/core-ai/fileStorage'
import {
  generateAudioFromGemini,
  GEMINI_TTS_MODEL,
  GeminiTtsHttpError,
  isValidGeminiVoice,
  type GeminiVoiceId,
} from '@dhcb/core-ai/geminiTts'
import { getPgPool } from '@dhcb/core-db/pgPool'
import { CallPacer, formatWait, parseMaxCalls } from './lib/seedQuotaGuard.ts'
import {
  claimStory,
  loadManifest,
  markRedone,
  needsRedo,
  ownerOf,
  saveManifest,
} from './lib/storyModelManifest.ts'
import { STORY_KIND_VOICE } from '../apps/dhcb/src/lib/stories.ts'
import type { StoryKind } from '../apps/dhcb/src/data/stories/index.ts'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: path.join(PROJECT_ROOT, '.env') })

const args = process.argv.slice(2)
const FORCE = args.includes('--force') || process.env.FORCE === '1'
const MANIFEST_FILE =
  process.env.SEED_STORY_MODELS_FILE?.trim() || path.join(PROJECT_ROOT, '.seed-story-models.json')
const limitArg = args.find((a) => a.startsWith('--limit='))
const LIMIT = limitArg ? Number(limitArg.split('=')[1]) : Infinity
const BASE_URL = process.env.BASE_URL || ''
const BATCH_SIZE = Number(process.env.SEED_BATCH_SIZE) || 3
const BATCH_PAUSE_MS = Number(process.env.SEED_BATCH_PAUSE_MS) || 61_000
const MIN_INTERVAL_MS = Number(process.env.SEED_MIN_INTERVAL_MS ?? 7000)
if (!Number.isFinite(MIN_INTERVAL_MS) || MIN_INTERVAL_MS < 0) {
  console.error('❌ SEED_MIN_INTERVAL_MS không hợp lệ (cần số ≥ 0, đơn vị ms)')
  process.exit(1)
}
const maxCallsArg = args.find((a) => a.startsWith('--max-calls='))?.split('=')[1]
let MAX_CALLS: number
try {
  MAX_CALLS = parseMaxCalls(maxCallsArg ?? process.env.SEED_MAX_CALLS)
} catch (err) {
  console.error(`❌ ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

type Lang = 'en-US' | 'vi-VN'

// Hash PHẢI khớp hoàn toàn với packages/core-ai/tts.ts (endpoint /api/tts) — cùng công thức
// text + lang + voice + VOICE_VERSION dùng chung cho MỌI provider (server không phân biệt
// Google/Gemini/ElevenLabs khi tính hash, chỉ khác hàm sinh audio).
function hashText(text: string, lang: Lang, voice: string): string {
  return crypto
    .createHash('sha256')
    .update(text + lang + voice + VOICE_VERSION)
    .digest('hex')
    .slice(0, 32)
}

interface StoryLineRaw {
  en: string
  vi: string
}
interface StoryJson {
  kind: StoryKind
  lines: StoryLineRaw[]
  moralEn?: string
  moralVi?: string
}

interface Job {
  /** Tên file truyện — khoá trong sổ model. */
  storyId: string
  text: string
  lang: Lang
  voice: GeminiVoiceId
}

async function main(): Promise<void> {
  const storyDir = path.join(PROJECT_ROOT, 'apps/dhcb/public/data/stories')
  if (!fs.existsSync(storyDir)) {
    console.error(
      `❌ Chưa có ${storyDir} (chạy \`node scripts/gen-stories-json.mjs\` trước khi seed).`,
    )
    process.exit(1)
  }

  const storyFiles = fs
    .readdirSync(storyDir)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')

  // Đọc hết trước rồi sắp truyện NGẮN lên đầu (theo số câu tăng dần) — xem lý do ở ghi chú
  // đầu file. lineCount có sẵn trong JSON (gen-stories-json.mjs đã tính), fallback đếm
  // lines.length nếu thiếu field (file cũ/thủ công).
  const stories = storyFiles
    .map((file) => ({
      file,
      story: JSON.parse(fs.readFileSync(path.join(storyDir, file), 'utf8')) as StoryJson & {
        lineCount?: number
      },
    }))
    .sort(
      (a, b) =>
        (a.story.lineCount ?? a.story.lines.length) - (b.story.lineCount ?? b.story.lines.length),
    )

  const jobs: Job[] = []
  for (const { file, story } of stories) {
    const voice = STORY_KIND_VOICE[story.kind]
    if (!isValidGeminiVoice(voice)) {
      console.warn(`⚠️  Giọng "${voice}" (thể loại ${story.kind}) không hợp lệ — bỏ qua ${file}.`)
      continue
    }
    for (const line of story.lines) {
      jobs.push({ storyId: file, text: line.en, lang: 'en-US', voice })
      jobs.push({ storyId: file, text: line.vi, lang: 'vi-VN', voice })
    }
    if (story.moralEn) jobs.push({ storyId: file, text: story.moralEn, lang: 'en-US', voice })
    if (story.moralVi) jobs.push({ storyId: file, text: story.moralVi, lang: 'vi-VN', voice })
  }

  // --limit cắt TRƯỚC khi lọc theo chủ model (để "95%" luôn tính trên toàn bộ danh sách, không lệch theo model).
  const sliced = jobs.slice(0, LIMIT)
  let manifest = loadManifest(MANIFEST_FILE)
  const limitedJobs = sliced.filter(
    (j) => ownerOf(manifest, j.storyId, GEMINI_TTS_MODEL) !== 'other',
  )
  const otherStories = new Set(
    sliced
      .filter((j) => ownerOf(manifest, j.storyId, GEMINI_TTS_MODEL) === 'other')
      .map((j) => j.storyId),
  )
  console.log(
    `🎙️  Model ${GEMINI_TTS_MODEL}: bỏ qua ${otherStories.size} truyện thuộc model khác ` +
      `(${sliced.length - limitedJobs.length} câu) — mỗi truyện chỉ một model.`,
  )
  console.log(
    `📚 ${storyFiles.length} truyện (ngắn → dài) — ${limitedJobs.length}/${jobs.length} câu cần xét. ` +
      `Giới hạn tốc độ: ${BATCH_SIZE} lệnh gọi / nghỉ ${Math.round(BATCH_PAUSE_MS / 1000)}s.`,
  )

  const pool = getPgPool()
  let ok = 0
  let skip = 0
  let error = 0
  let callsSinceLastPause = 0
  let consecutiveQuotaFails = 0
  let apiCalls = 0 // lệnh gọi API THẬT đã gửi (kể cả lệnh bị lỗi) — so với MAX_CALLS
  const pacer = new CallPacer(MIN_INTERVAL_MS)
  let stoppedPerDay = false

  const isQuotaError = (err: unknown): boolean =>
    /\(429\)|RESOURCE_EXHAUSTED|quota/i.test(err instanceof Error ? err.message : String(err))

  // Ngưỡng DỪNG HẲN khi quota đã hết THẬT (ngày/tháng, không phải chỉ lệch nhịp RPM) — phân biệt
  // với retry-1-lần ở trong vòng lặp (dành cho lệch nhịp tạm thời). Nếu sau khi đã nghỉ+thử lại mà
  // VẪN liên tiếp dính quota nhiều câu — chạy tiếp chỉ tốn thời gian vô ích (quota ngày không tự hồi
  // trong vài phút) — dừng lại, để cache (skip) làm phần đã seed, chạy lại sau (cron/thủ công) khi
  // quota hồi. Chỉnh qua SEED_MAX_CONSECUTIVE_QUOTA_FAILS nếu cần khác 2.
  const MAX_CONSECUTIVE_QUOTA_FAILS = Number(process.env.SEED_MAX_CONSECUTIVE_QUOTA_FAILS) || 2

  // Truyện hiện tại chưa ai nhận: sẽ được model này NHẬN ở câu đầu tiên tạo thành công.
  let currentStory = ''
  let pendingClaim = false

  /** Ghi sổ: truyện này thuộc model hiện tại. */
  const claim = (storyId: string): void => {
    manifest = claimStory(manifest, storyId, GEMINI_TTS_MODEL, [])
    saveManifest(MANIFEST_FILE, manifest)
    pendingClaim = false
  }

  for (let i = 0; i < limitedJobs.length; i++) {
    const { storyId, text, lang, voice } = limitedJobs[i]!
    const hash = hashText(text, lang, voice)
    process.stdout.write(`\r[${i + 1}/${limitedJobs.length}] ok=${ok} skip=${skip} lỗi=${error}   `)

    try {
      // Vào truyện mới chưa ai nhận: model này sẽ nhận nó ở câu đầu tiên tạo thành công. (Truyện đã seed dở
      // từ trước/đã trộn model được xử lý riêng bằng scripts/seed-stories-adopt-models.ts.)
      if (storyId !== currentStory) {
        currentStory = storyId
        pendingClaim = ownerOf(manifest, storyId, GEMINI_TTS_MODEL) === 'unclaimed'
      }

      const redoThis = needsRedo(manifest, storyId, hash)
      if (!FORCE && !redoThis) {
        const { rows } = await pool.query('select 1 from public.tts_cache where hash = $1', [hash])
        if (rows.length > 0) {
          skip++
          continue
        }
      }

      // Gọi Gemini — tự thử lại 1 lần nếu gặp 429 GIỮA lô (chưa tới ngưỡng nghỉ theo lịch),
      // để không mất câu này chỉ vì lệch nhịp vài trăm ms so với cửa sổ RPM thật của Google.
      // Hết trần số lệnh của lần chạy này → dừng sạch TRƯỚC khi gửi thêm lệnh (không tốn quota thừa).
      if (apiCalls >= MAX_CALLS) {
        console.log(
          `\n🧮 Đã gửi ${apiCalls}/${MAX_CALLS} lệnh (trần --max-calls) — dừng sạch. ` +
            `Chạy lại sau (mỗi ngày một lần) để seed tiếp.`,
        )
        break
      }
      let audioBuffer: ArrayBuffer
      try {
        await pacer.beforeCall()
        apiCalls++
        audioBuffer = await generateAudioFromGemini(text, voice)
        callsSinceLastPause++
      } catch (err) {
        callsSinceLastPause++
        if (!isQuotaError(err)) throw err
        // 429 THEO NGÀY: thử lại trong ngày chắc chắn vẫn 429 → dừng ngay, báo giờ hồi.
        if (err instanceof GeminiTtsHttpError && err.perDayQuota) {
          const when =
            err.retryAfterSec === null
              ? 'thường hồi lúc ~08:00 UTC (nửa đêm giờ Thái Bình Dương)'
              : `Google báo hồi sau ${formatWait(err.retryAfterSec)}`
          console.log(
            `\n🛑 Hết hạn mức THEO NGÀY của model — dừng ngay, không thử lại (vô ích). ${when}. ` +
              `Đã seed ${ok} câu mới (${skip} câu cũ đã có sẵn).`,
          )
          stoppedPerDay = true
          break
        }
        process.stdout.write(
          `\n⏸️  429 giữa lô — nghỉ ${Math.round(BATCH_PAUSE_MS / 1000)}s rồi thử lại câu này...\n`,
        )
        await sleep(BATCH_PAUSE_MS)
        callsSinceLastPause = 0
        await pacer.beforeCall()
        apiCalls++
        audioBuffer = await generateAudioFromGemini(text, voice)
        callsSinceLastPause++
      }

      // iv NGẪU NHIÊN mỗi lần mã hoá, PHẢI lưu kèm bản ghi (migration 0038).
      const { cipher: encrypted, iv_b64: ivB64 } = await encryptAudio(audioBuffer, hash)
      const fileName = `${lang}/${voice}/${hash}.wav`
      const audioUrl = await saveAudio('tts-cache', fileName, encrypted, BASE_URL)
      await pool.query(
        `insert into public.tts_cache (hash, lang, voice, audio_url, iv, last_accessed_at)
         values ($1, $2, $3, $4, $5, now())
         on conflict (hash) do update set
           audio_url = excluded.audio_url, iv = excluded.iv, last_accessed_at = now()`,
        [hash, lang, voice, audioUrl, ivB64],
      )
      ok++
      consecutiveQuotaFails = 0
      if (pendingClaim) claim(storyId)
      if (redoThis) {
        manifest = markRedone(manifest, storyId, hash)
        saveManifest(MANIFEST_FILE, manifest)
      }
    } catch (err) {
      error++
      console.error(
        `\n❌ Lỗi câu "${text.slice(0, 60)}..." (${voice}/${lang}): ${err instanceof Error ? err.message : String(err)}`,
      )

      if (isQuotaError(err)) {
        consecutiveQuotaFails++
        if (consecutiveQuotaFails >= MAX_CONSECUTIVE_QUOTA_FAILS) {
          console.log(
            `\n🛑 Chạm quota THẬT (${consecutiveQuotaFails} câu liên tiếp vẫn 429 dù đã nghỉ+thử lại) ` +
              `— dừng lại, không cố tiếp vô ích. Đã seed ${ok} câu mới (${skip} câu cũ đã có sẵn). ` +
              `Chạy lại lệnh này sau (quota Google thường hồi theo NGÀY) — câu đã xong sẽ tự bỏ qua.`,
          )
          break
        }
      } else {
        consecutiveQuotaFails = 0
      }
    }

    // Nghỉ theo lịch — CHỈ đếm lệnh gọi API thật (câu cache HIT ở trên "continue" trước khi
    // tới đây, không tính). Nghỉ ở cuối vòng lặp (không phải đầu) để không nghỉ thừa sau câu
    // cuối cùng khi đã xong hết.
    if (callsSinceLastPause >= BATCH_SIZE && i < limitedJobs.length - 1) {
      process.stdout.write(
        `\n⏳ Đủ ${BATCH_SIZE} lệnh gọi — nghỉ ${Math.round(BATCH_PAUSE_MS / 1000)}s...\n`,
      )
      await sleep(BATCH_PAUSE_MS)
      callsSinceLastPause = 0
    }
  }

  console.log(`\n\n✅ Xong — tạo mới ${ok}, đã có sẵn ${skip}, lỗi ${error}.`)
  await pool.end()
  // Dừng vì hết hạn mức ngày là chuyện BÌNH THƯỜNG của gói miễn phí, không phải lỗi → thoát 0.
  process.exit(error > 0 && !stoppedPerDay ? 1 : 0)
}

main().catch((err) => {
  console.error('❌ Lỗi không mong đợi:', err)
  process.exit(1)
})
