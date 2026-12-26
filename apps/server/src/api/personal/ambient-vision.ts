// api/ambient-vision.ts — V3 Ambient Vision & Screen Grounding Endpoint.
import { z } from 'zod'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  validateAuth,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { analyzeAmbientScreenFrame } from '@dhcb/core-ai/ambientVisionService'
import {
  assessLearnerSafety,
  IMMINENT_SAFETY_TEXT,
  withKeywordSafety,
  withSafetyNotice,
} from '@dhcb/core-ai/learnerSafety'
import { isAppError, toErrorBody } from '@dhcb/core-errors/appError'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import { checkAndConsumeUsage, refundUsage } from '@dhcb/core-billing/usage'
import { readJsonBody, validateBody } from '@dhcb/core-http/validation'

const AmbientVisionRequestSchema = z
  .object({
    imageBase64: z.string().min(10, 'Ảnh không hợp lệ'),
    focusHint: z.string().max(300).optional(),
  })
  .strict()

export default async function handler(req: Request): Promise<Response> {
  const headers = { ...getCorsHeaders(req), ...SECURITY_HEADERS }

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 40, 'ambient_vision'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/ambient-vision' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, headers)
  }

  const auth = await validateAuth(req)
  if (!auth) {
    return jsonResponse({ error: 'Unauthorized' }, 401, headers)
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, headers)
  }

  // Đọc + kiểm body TRƯỚC khi trừ lượt: request hỏng không được đốt lượt AI của người dùng
  // (audit 2026-10-26, AUD-CODE-001 — trước đây vỏ `{ ok, raw }` bị đưa thẳng vào schema ⇒ 500).
  const body = await readJsonBody(req)
  if (!body.ok) return jsonResponse({ error: body.error.message }, body.error.status, headers)
  const parsed = validateBody(AmbientVisionRequestSchema, body.raw)
  if (!parsed.ok) return jsonResponse({ error: parsed.error.message }, parsed.error.status, headers)

  const said = parsed.data.focusHint ?? ''

  // Đếm lượt như chế độ 'chat' — endpoint gọi Gemini Vision trả phí, phải chịu hạn mức
  // Free/Pro như mọi đường AI khác (vá lỗ hổng chi phí 2026-08-23, đề xuất N1 mục B3).
  const gate = await checkAndConsumeUsage(auth.userId, 'chat')
  if (!gate.ok) {
    logSecurityEvent('USAGE_LIMIT', clientIp, { path: '/api/ambient-vision' })
    return jsonResponse(withKeywordSafety({ error: gate.message }, said), 429, headers)
  }

  // Lớp nhận biết khủng hoảng, chung với /api/agent (learnerSafety.ts). Chỉ đọc được lời dặn gõ tay:
  // chữ nằm trong ảnh màn hình thì máy chủ không đọc.
  const notice = await assessLearnerSafety({ message: said, recentUserTurns: [] })
  const reply = (body: object, status: number) =>
    jsonResponse(withSafetyNotice(body, notice), status, headers)
  if (notice?.level === 'imminent') {
    await refundUsage(auth.userId, 'chat', gate.day).catch(() => {})
    return reply({ error: IMMINENT_SAFETY_TEXT }, 422)
  }

  try {
    const insight = await analyzeAmbientScreenFrame(parsed.data.imageBase64, parsed.data.focusHint)
    return reply({ insight }, 200)
  } catch (err) {
    // Provider lỗi → trả lại lượt vừa trừ
    refundUsage(auth.userId, 'chat', gate.day).catch(() => {})
    if (isAppError(err)) {
      return reply(toErrorBody(err), err.status)
    }
    return reply({ error: 'Lỗi phân tích thị giác môi trường' }, 500)
  }
}
