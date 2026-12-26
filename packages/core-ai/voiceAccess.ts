// api/_lib/voiceAccess.ts — Gói nào được dùng giọng nào (server = nguồn sự thật, không tin
// client). PHẢI khớp tay với src/lib/voiceTiers.ts (dự án không share code giữa api/ và
// src/ — 2 tsconfig riêng).
import {
  VOICE_IDS,
  DEFAULT_VOICE,
  DEFAULT_SEED_VOICE_IDS,
  STUDIO_VOICE_IDS,
  type VoiceId,
  type StudioVoiceId,
} from './googleTts.js'
import {
  ELEVEN_VOICE_IDS,
  elevenVoiceGender,
  isValidElevenVoice,
  type ElevenVoiceId,
} from './elevenLabsTts.js'
import { GEMINI_VOICE_IDS, type GeminiVoiceId } from './geminiTts.js'
import type { Plan } from '@dhcb/core-billing/plan'

// Gộp 4 nguồn giọng: Chirp3-HD (Google) + giọng đặc biệt ElevenLabs + giọng Studio
// (Google Cloud TTS cao cấp, chỉ tiếng Anh) + giọng Gemini (CHỈ dùng cho đọc truyện, xem
// packages/core-ai/geminiTts.ts).
export type AnyVoiceId = VoiceId | ElevenVoiceId | StudioVoiceId | GeminiVoiceId

// free: 8 giọng đã seed sẵn + 6 giọng Gemini đọc truyện.
// vip:  14 giọng Chirp3-HD + ElevenLabs + 2 giọng Studio + Gemini.
// Studio ($24/1 triệu ký tự, không có hạn mức miễn phí, đắt gấp 12 lần Chirp3-HD) và ElevenLabs tính
// tiền theo ký tự nên không mở cho mọi người khi nền tảng miễn phí (2026-12-26).
// Xuất ra để test đối chiếu tự động với bảng client (api/_lib/voiceTierParity.test.ts).
export const VOICE_TIERS: Record<Plan, AnyVoiceId[]> = {
  free: [...DEFAULT_SEED_VOICE_IDS, ...GEMINI_VOICE_IDS],
  vip: [...VOICE_IDS, ...ELEVEN_VOICE_IDS, ...STUDIO_VOICE_IDS, ...GEMINI_VOICE_IDS],
}

// Giọng mặc định THEO GIỚI TÍNH. PHẢI khớp defaultVoiceForGender() trong
// apps/dhcb/src/lib/voiceTiers.ts (client tự clamp trước để nhãn hiển thị khớp giọng thật).
const DEFAULT_MALE_VOICE: VoiceId = 'Puck'
const MALE_VOICE_IDS: ReadonlySet<string> = new Set([
  'Puck',
  'Charon',
  'Fenrir',
  'Orus',
  'Algieba',
  'Iapetus',
  'Umbriel',
  'Studio-Q',
])

// Giới tính của MỌI giọng, kể cả giọng Gemini ("Gemini-Orus" → "Orus" → nam).
function voiceGender(voice: AnyVoiceId): 'female' | 'male' {
  if (isValidElevenVoice(voice)) return elevenVoiceGender(voice)
  const base = voice.startsWith('Gemini-') ? voice.slice('Gemini-'.length) : voice
  return MALE_VOICE_IDS.has(base) ? 'male' : 'female'
}

function defaultVoiceForGender(gender: 'female' | 'male'): VoiceId {
  return gender === 'male' ? DEFAULT_MALE_VOICE : DEFAULT_VOICE
}

// Trả về đúng voice nếu user được phép dùng; nếu không (bị hạ gói / hết khuyến mãi / cố tình
// gửi voice ngoài quyền) → âm thầm hạ giọng thay vì lỗi cứng, giữ trải nghiệm mượt (giống cách
// app fail-open ở usage.ts) — UI phía client đã tự ẩn lựa chọn ngoài quyền rồi, nên nhánh này
// chỉ chặn trường hợp cố tình gọi thẳng API.
//
// Thứ tự hạ giọng (2026-08-10 — trước đây mọi trường hợp đều rơi thẳng về DEFAULT_VOICE):
//   1. Giọng Gemini chưa mở khoá → giọng Chirp3-HD CÙNG TÊN (Gemini-Leda → Leda) nếu được
//      phép. Giữ đúng "chất giọng" nhân vật của thể loại truyện thay vì nhảy về Kore.
//   2. Còn lại → giọng mặc định CÙNG GIỚI TÍNH (Kore/Puck). Trước đây user đang nghe giọng
//      nam mà hết hạn gói sẽ đột ngột nghe giọng nữ — bất ngờ không cần thiết.
export async function clampVoiceToPlan(voice: AnyVoiceId, plan: Plan): Promise<AnyVoiceId> {
  const allowed = VOICE_TIERS[plan]
  if (allowed.includes(voice)) return voice
  if (voice.startsWith('Gemini-')) {
    const base = voice.slice('Gemini-'.length) as AnyVoiceId
    if (allowed.includes(base)) return base
  }
  return defaultVoiceForGender(voiceGender(voice))
}
