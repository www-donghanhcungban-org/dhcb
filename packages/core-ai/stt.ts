// api/stt.ts — Vercel Edge Function / chạy qua server.ts (Express) khi deploy VPS
// Endpoint: POST /api/stt
// Body: { audio_b64: string, mime?: string, lang?: 'en' | 'vi' }
// Trả về: { text: string }
//
// Nhiệm vụ: nhận đoạn audio người dùng vừa nói (ghi âm ở trình duyệt bằng MediaRecorder,
// mã hóa base64) → gọi Groq/OpenAI Whisper → trả lại văn bản để đưa vào luồng hội thoại
// trong chế độ "Luyện nói song ngữ".
//
// Khác với /api/tts: STT không cache (mỗi lần nói là audio khác nhau), nên chỉ cần
// auth + rate limit + giới hạn dung lượng. API key giữ ở server — xem api/_lib/openaiStt.ts
// (ưu tiên GROQ_API_KEY, fallback OPENAI_API_KEY).

import { hasGroqKey } from './groqKeyPool.js'
import { z } from 'zod'
import { transcribeAudio, type SttLang } from './openaiStt.js'
import { transcribeLocal } from './voiceLocal.js'
import { observeStt, runSttProvider } from './sttPerf.js'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  validateContentType,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { resolveActor } from '@dhcb/core-auth/guest'
import { checkAndConsumeActorUsage, refundActorUsage } from '@dhcb/core-auth/actorUsage'
import { checkJsonBody, readJsonBody, validateBody } from '@dhcb/core-http/validation'
import { jsonResponse, getClientIp, logInternalError } from '@dhcb/core-http/http'
import { base64ToBytes } from '@dhcb/core-db/base64'

// Giới hạn dung lượng base64 (~8MB chuỗi ≈ ~6MB audio thật, đủ cho ~1–2 phút nói).
const MAX_AUDIO_B64 = 8 * 1024 * 1024
const VALID_LANGS: SttLang[] = ['en', 'vi']

function isValidLang(v: string): v is SttLang {
  return VALID_LANGS.includes(v as SttLang)
}

const SttBodySchema = z.object({
  liveVoice: z.boolean().optional(),
  audio_b64: z
    .string({ error: 'Thiếu audio_b64' })
    .trim()
    .min(1, 'Thiếu audio_b64')
    .refine((v) => v.length <= MAX_AUDIO_B64, {
      error: 'Đoạn ghi âm quá dài — nói ngắn hơn',
      params: { status: 413 },
    }),
  mime: z.string().trim().optional(),
  lang: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : 'en'))
    .refine((v): v is SttLang => isValidLang(v), {
      error: (ctx) => `lang không hợp lệ: ${ctx.input}`,
    }),
})

export default async function handler(
  req: Request,
  parsedBody?: { raw: unknown },
): Promise<Response> {
  if (req.method !== 'POST') return handleRequest(req, parsedBody)
  return observeStt(() => handleRequest(req, parsedBody))
}

async function handleRequest(req: Request, parsedBody?: { raw: unknown }): Promise<Response> {
  const corsHeaders = getCorsHeaders(req)
  const allHeaders = { ...corsHeaders, ...SECURITY_HEADERS }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: allHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, allHeaders)
  }

  const clientIp = getClientIp(req)

  if (!validateContentType(req)) {
    logSecurityEvent('INVALID_CONTENT_TYPE', clientIp, { path: '/api/stt' })
    return jsonResponse({ error: 'Content-Type phải là application/json' }, 415, allHeaders)
  }

  // Rate limit: 15 request/phút mỗi IP (STT tốn tiền API nên giới hạn chặt vừa phải).
  if (!(await checkRateLimit(clientIp, 15, 'stt'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/stt' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, allHeaders)
  }

  // Bắt buộc có danh tính — tài khoản thật, hoặc KHÁCH VÃNG LAI với hạn mức dùng thử rất thấp
  // (docs/specs/2026-09-15-mo-xem-web-khong-can-dang-nhap.md). Không có cả hai → 401 như cũ.
  const actor = await resolveActor(req)
  if (!actor) {
    logSecurityEvent('AUTH_FAILED', clientIp, { path: '/api/stt' })
    return jsonResponse({ error: 'Chưa đăng nhập hoặc phiên hết hạn' }, 401, allHeaders)
  }

  const bodyResult = parsedBody ? checkJsonBody(parsedBody.raw) : await readJsonBody(req)
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error.message }, bodyResult.error.status, allHeaders)
  }
  const parsed = validateBody(SttBodySchema, bodyResult.raw)
  if (!parsed.ok) {
    return jsonResponse({ error: parsed.error.message }, parsed.error.status, allHeaders)
  }

  if (parsed.data.liveVoice && !hasGroqKey()) {
    return jsonResponse({ error: 'Đàm thoại chưa sẵn sàng.' }, 503, allHeaders)
  }
  const audioB64 = parsed.data.audio_b64
  const mime = parsed.data.mime || 'audio/webm'
  const lang = parsed.data.lang

  let audio: ArrayBuffer
  try {
    audio = base64ToBytes(audioB64).buffer as ArrayBuffer
  } catch {
    return jsonResponse({ error: 'audio_b64 không phải base64 hợp lệ' }, 400, allHeaders)
  }

  // Giới hạn lượt STT ở SERVER (theo gói Free/Pro) — STT tốn tiền API riêng.
  const gate = await checkAndConsumeActorUsage(actor, 'stt', clientIp)
  if (!gate.ok) {
    logSecurityEvent('USAGE_LIMIT', clientIp, { path: '/api/stt' })
    return jsonResponse(
      { error: gate.message, guestTrialExhausted: gate.guestTrialExhausted },
      429,
      allHeaders,
    )
  }

  try {
    // Thử nhận dạng tại máy trước (mặc định tắt); không được thì dùng nhà cung cấp.
    const text =
      (await transcribeLocal(audio, lang)) ??
      (await runSttProvider(() => transcribeAudio(audio, mime, lang)))
    return jsonResponse({ text }, 200, allHeaders)
  } catch {
    // Provider STT lỗi → người dùng không nhận được kết quả: hoàn lại lượt vừa trừ.
    await refundActorUsage(actor, 'stt', gate.day, clientIp)
    logInternalError('STT_PROVIDER_FAILED', 'stt')
    return jsonResponse(
      { error: 'Không nhận diện được giọng nói — bạn thử lại sau ít giây nhé.' },
      500,
      allHeaders,
    )
  }
}

export const config = { runtime: 'edge' }
