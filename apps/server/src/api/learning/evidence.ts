// Bằng chứng hội thoại CEFR: các hoạt động của bốn môn đã gỡ không còn nhận hoặc trả dữ liệu.
import { getPgPool } from '@dhcb/core-db/pgPool'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  validateAuth,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { jsonResponse, getClientIp, internalErrorResponse } from '@dhcb/core-http/http'
import {
  CEFR_DIALOGUE_ACTION,
  CEFR_DIALOGUE_START_ACTION,
} from '@dhcb/core-contracts/cefrDialogueCheck'
import { handleCefrDialogueCheck, handleCefrDialogueStart } from '../_lib/cefrDialogueCheck.js'

export default async function handler(req: Request): Promise<Response> {
  const headers = { ...getCorsHeaders(req), ...SECURITY_HEADERS }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })

  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 60, 'learning-evidence'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/learning/evidence' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429, headers)
  }
  const auth = await validateAuth(req)
  if (!auth) return jsonResponse({ error: 'Unauthorized' }, 401, headers)

  if (req.method === 'GET') {
    return jsonResponse(
      { error: 'Hoạt động học này không còn mở', code: 'SUBJECT_RETIRED' },
      410,
      headers,
    )
  }
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, headers)

  const action = new URL(req.url).searchParams.get('action')
  if (action === null) {
    return jsonResponse(
      { error: 'Hoạt động học này không còn mở', code: 'SUBJECT_RETIRED' },
      410,
      headers,
    )
  }
  if (action !== CEFR_DIALOGUE_START_ACTION && action !== CEFR_DIALOGUE_ACTION) {
    return jsonResponse({ error: 'Action không hợp lệ', code: 'BAD_ACTION' }, 400, headers)
  }
  try {
    if (action === CEFR_DIALOGUE_START_ACTION) {
      return await handleCefrDialogueStart(req, auth.userId, headers)
    }
    return await handleCefrDialogueCheck(req, getPgPool(), auth.userId, headers)
  } catch (err: unknown) {
    return internalErrorResponse(err, headers, 'learning-evidence')
  }
}
