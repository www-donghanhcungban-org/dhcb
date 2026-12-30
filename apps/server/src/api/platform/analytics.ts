import { z } from 'zod'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  validateAuth,
} from '@dhcb/core-auth/security'
import { validateBody, readJsonBody } from '@dhcb/core-http/validation'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'

// Chỉ nhận định dạng hợp lệ từ phiên bản cũ, không ghi sự kiện.
const EVENT_TYPES = [
  'landing_view',
  'cta_click',
  'share_click',
  'daily_plan_impression',
  'daily_plan_click',
  'onboarding_step_view',
  'onboarding_skip',
  'session_done_view',
  'session_done_more',
] as const

const AnalyticsSchema = z.object({
  event: z.enum(EVENT_TYPES),
  refCode: z.string().max(100).optional(),
  utmSource: z.string().max(100).optional(),
  path: z.string().max(100).optional(),
})

export default async function handler(req: Request): Promise<Response> {
  const allHeaders = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: allHeaders })

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, allHeaders)
  }

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 120, 'analytics'))) {
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, allHeaders)
  }

  const parsedBody = await readJsonBody(req)
  if (!parsedBody.ok)
    return jsonResponse({ error: parsedBody.error.message }, parsedBody.error.status, allHeaders)
  const result = validateBody(AnalyticsSchema, parsedBody.raw)
  if (!result.ok)
    return jsonResponse({ error: result.error.message }, result.error.status, allHeaders)
  await validateAuth(req)
  return jsonResponse({ ok: true }, 200, allHeaders)
}
