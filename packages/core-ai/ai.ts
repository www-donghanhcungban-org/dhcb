// api/ai.ts — chạy qua server.ts (Express) khi deploy VPS — proxy gọi AI (Anthropic chính,
// Groq/Gemini dự phòng).
// Giữ API key ở phía server (biến môi trường ANTHROPIC_API_KEY, KHÔNG có tiền tố VITE_
// nên sẽ không bị đóng gói vào file JS gửi cho browser).
//
// Frontend (src/lib/ai.ts) chỉ gọi POST /api/agent với { prompt, messages } — không hề biết và
// không cần gửi API key.
//
// BẢO MẬT: `prompt` là mã chế độ + tham số đã kiểm (core-contracts/tutorPrompt.ts). Chỉ dẫn hệ
// thống, model, khuôn JSON, trần token và cột đếm lượt đều do server suy ra từ mã đó, không nhận từ
// client. Nơi giữ chỉ dẫn được truyền vào qua `resolvePrompt` (apps/server/src/api/platform/agent.ts)
// vì gói lõi không phụ thuộc gói môn học.

import { z } from 'zod'
import {
  getCorsHeaders,
  SECURITY_HEADERS,
  checkRateLimit,
  validateContentType,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { resolveActor } from '@dhcb/core-auth/guest'
import { checkAndConsumeActorUsage, refundActorUsage } from '@dhcb/core-auth/actorUsage'
import { callGemini } from './geminiApi.js'
import { recordAiTokenUsage, type AiTokenUsage } from './aiTokenUsage.js'
import { callGroqChatWithKeyPool } from './chatProviders.js'
import { callAnthropicText, type AnthropicTextResult } from './anthropicClient.js'
import { describeAnthropicFailure } from './providerFailure.js'
import { hasGroqKey } from './groqKeyPool.js'
import { withConcurrencyLimit } from '@dhcb/core-db/concurrencyLimiter'
import { createRequestLogger } from '@dhcb/core-db/logger'
import { createRequestId } from '@dhcb/core-db/requestId'
import { incrementCounter, recordLatency } from '@dhcb/core-db/metrics'
import { jsonResponse, getClientIp } from '@dhcb/core-http/http'
import { validateBody } from '@dhcb/core-http/validation'
// Model + guardrail tách sang aiConfig.ts để script eval offline (scripts/eval-tutor.ts)
// dùng chung đúng một nguồn — đổi model ở đây tự động phản ánh vào bài đánh giá (⑤ T1).
import {
  GEMINI_CHAT_MODEL,
  GROQ_CHAT_MODEL,
  SYSTEM_GUARDRAIL,
  getAnthropicRoute,
} from './aiConfig.js'
import { assessSafety, keywordSafetyNotice } from './safetyGuard.js'
import { CALL_FOR_HELP, IMMINENT_SAFETY_REPLY } from './safetyReply.js'
import { agentSafetyGuidance, extractLearnerText } from './agentSafety.js'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import type { ResolveAgentPrompt } from './agentPrompt.js'
import { getGradingSchema } from './gradingSchemas.js'

// Thời gian chờ tối đa cho 1 lần gọi AI (ms) — tránh treo vô hạn khi nhà cung cấp chậm.
const AI_TIMEOUT_MS = 30_000

const MAX_BODY_BYTES = 64 * 1024 // 64KB — đủ cho 1 cuộc hội thoại dài
const MAX_MESSAGES = 30 // số tin cuối giữ lại từ lịch sử client gửi
const MAX_TOTAL_CONTENT = 40000 // tổng nội dung messages không quá 40000 ký tự

// Giữ các tin có `content` là chữ (cắt bớt nếu dài), bỏ qua phần tử khác: giao diện chỉ gửi chữ,
// và mọi nhà cung cấp AI phải nhận đúng những tin mà lớp an toàn đã đọc. Hội thoại chỉ có hai vai:
// khác `assistant` là lời người học, cùng quy ước với `extractLearnerText`. Handler này CỐ TÌNH
// lenient (không từ chối input lạ, chỉ coi như rỗng/cắt bớt).
function toTextMessages(
  messages: unknown[],
  maxChars: number,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages.flatMap((msg) => {
    if (typeof msg !== 'object' || msg === null) return []
    const { role, content } = msg as { role?: unknown; content?: unknown }
    if (typeof content !== 'string') return []
    return [
      {
        role: role === 'assistant' ? 'assistant' : 'user',
        content: content.trim().slice(0, maxChars),
      },
    ]
  })
}

function sumContentLength(messages: Array<{ content: string }>): number {
  return messages.reduce((sum, m) => sum + m.content.length, 0)
}

// Client gửi thứ không phải mảng → coi như chưa có tin nào (hành vi cũ, không từ chối).
const AgentBodySchema = z.looseObject({ messages: z.array(z.unknown()).catch([]) })

// Bản ứng dụng cũ mà server không nhận ra chế độ: mời tải lại, màn hiện nguyên văn câu này.
const MSG_OUTDATED_APP =
  'Ứng dụng đã có bản mới. Hãy tải lại trang rồi thử lại. / A new version is available — please reload the page and try again.'
const MSG_INVALID_PROMPT = 'Yêu cầu không hợp lệ. / Invalid request.'

// Thông điệp trả client khi Claude hỏng và KHÔNG còn provider dự phòng — song ngữ, có hành động
// rõ ràng (frontend hiện nguyên văn message server trả).
const MSG_AI_REFUSED =
  'AI không thể trả lời nội dung này. Hãy diễn đạt lại rồi thử lại. / The AI could not answer this — please rephrase and try again.'
const MSG_AI_BUSY =
  'AI đang bận hoặc gặp lỗi tạm thời, vui lòng thử lại sau ít phút. / The AI is busy — please try again in a few minutes.'

function anthropicFailureStatus(r: Exclude<AnthropicTextResult, { kind: 'success' }>): number {
  if (r.kind === 'network_error') return 504
  if (r.kind === 'unusable' && r.reason === 'refusal') return 422
  return 502
}

export async function handleAgentRequest(
  req: Request,
  resolvePrompt: ResolveAgentPrompt,
): Promise<Response> {
  // requestId riêng cho MỖI lượt gọi — ghép vào mọi dòng log của lượt này (Phase 01 mục 6,
  // docs/phases/01-foundation-os.md) để lọc đúng 1 request giữa hàng nghìn dòng log khác chạy
  // song song trên VPS. Chỉ ảnh hưởng NỘI DUNG LOG, không đổi response trả cho client.
  const requestId = createRequestId()
  const log = createRequestLogger('agent', requestId)

  const corsHeaders = getCorsHeaders(req)
  const allHeaders = { ...corsHeaders, ...SECURITY_HEADERS }

  // Xử lý preflight CORS
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: allHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: { message: 'Method not allowed' } }, 405, allHeaders)
  }

  // Lấy IP để rate limit
  const clientIp = getClientIp(req)

  // Kiểm tra Content-Type phải là application/json
  if (!validateContentType(req)) {
    logSecurityEvent('INVALID_CONTENT_TYPE', clientIp, { path: '/api/agent' })
    return jsonResponse(
      { error: { message: 'Content-Type phải là application/json' } },
      415,
      allHeaders,
    )
  }

  // Rate limit: tối đa 5 request/phút mỗi IP
  if (!(await checkRateLimit(clientIp, 5))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/agent' })
    return jsonResponse(
      { error: { message: 'Quá nhiều yêu cầu — thử lại sau 1 phút' } },
      429,
      allHeaders,
    )
  }

  // Ai đang gọi: tài khoản thật (cookie phiên) hoặc KHÁCH VÃNG LAI (header X-Guest-Id, dùng
  // thử giới hạn — xem docs/specs/2026-09-15-mo-xem-web-khong-can-dang-nhap.md). Không xác định
  // được cả hai → 401 y như trước.
  const actor = await resolveActor(req)
  if (!actor) {
    logSecurityEvent('AUTH_FAILED', clientIp, { path: '/api/agent' })
    return jsonResponse(
      { error: { message: 'Chưa đăng nhập hoặc phiên hết hạn' } },
      401,
      allHeaders,
    )
  }

  // Giới hạn kích thước request — tránh gửi nội dung khổng lồ
  const rawText = await req.text()
  if (rawText.length > MAX_BODY_BYTES) {
    return jsonResponse({ error: { message: 'Request quá lớn' } }, 413, allHeaders)
  }

  // Parse và kiểm tra body
  let rawBody: unknown
  try {
    rawBody = JSON.parse(rawText)
  } catch {
    return jsonResponse({ error: { message: 'Body không hợp lệ (cần JSON)' } }, 400, allHeaders)
  }

  // Không dùng readJsonBody (core-http/validation) vì body Request đã đọc qua req.text() ở trên để
  // kiểm tra MAX_BODY_BYTES — stream chỉ đọc được 1 lần.
  const parsedBody = validateBody(AgentBodySchema, rawBody)
  if (!parsedBody.ok) {
    return jsonResponse(
      { error: { message: parsedBody.error.message } },
      parsedBody.error.status,
      allHeaders,
    )
  }

  // ── Chế độ → chỉ dẫn hệ thống ────────────────────────────────────────────────
  // Chưa trừ lượt ở đây nên từ chối không cần hoàn. Nhật ký chỉ ghi LOẠI, không ghi nội dung.
  const resolved = resolvePrompt(parsedBody.data)
  if (resolved.kind !== 'ok') {
    incrementCounter(`agent_prompt_${resolved.kind}`)
    log.warn(`agent_prompt_${resolved.kind}`)
    const message = resolved.kind === 'invalid' ? MSG_INVALID_PROMPT : MSG_OUTDATED_APP
    // Yêu cầu hỏng không được làm người đang gặp khó khăn mất số gọi. Chỉ chạy tầng từ khoá: không
    // tốn lượt gọi AI cho yêu cầu bị từ chối. Chưa biết chế độ nên đọc mọi tin của người học.
    const said = extractLearnerText({
      messages: ('messages' in resolved && resolved.messages) || parsedBody.data.messages,
      task: 'grade',
    })
    const safety = keywordSafetyNotice(said.message)
    if (!safety) return jsonResponse({ error: { message } }, 400, allHeaders)
    // Bản ứng dụng cũ không có thẻ hỗ trợ, chỉ hiện `message`, nên số gọi nằm cả trong lời.
    return jsonResponse(
      {
        error: { message: `${CALL_FOR_HELP.replaceAll('**', '')}\n\n${message}` },
        safety,
      },
      400,
      allHeaders,
    )
  }
  if (resolved.legacy) {
    incrementCounter('agent_prompt_legacy')
    log.info('agent_prompt_legacy')
  }
  const { mode, task, outputSchema: outputSchemaName, maxTokens, dataTurn } = resolved.prompt

  // Bản client gửi, trước khi cắt độ dài: lớp an toàn bên dưới đọc bản này.
  const rawMessages = (resolved.messages ?? parsedBody.data.messages).slice(-MAX_MESSAGES)
  // Chữ của người học trong yêu cầu này, cho lớp nhận biết khủng hoảng.
  const learner = extractLearnerText({ messages: rawMessages, task })
  // Từ chối trước khi gọi AI: không có mô hình nào đọc câu này nữa, nên tầng từ khoá phải tự báo thẻ.
  const reject = (body: Record<string, unknown>, status: number) => {
    const safety = keywordSafetyNotice(learner.message)
    return jsonResponse(safety ? { ...body, safety } : body, status, allHeaders)
  }

  const learnerMessages = toTextMessages(rawMessages, resolved.prompt.maxMessageChars)
  if (sumContentLength(learnerMessages) > MAX_TOTAL_CONTENT) {
    return reject({ error: { message: 'Nội dung hội thoại quá dài' } }, 413)
  }
  const sanitizedMessages = dataTurn
    ? [{ role: 'user', content: dataTurn }, ...learnerMessages]
    : learnerMessages

  // Chọn nhà cung cấp AI: Anthropic → Groq → Gemini (2026-10-09, chủ dự án chốt: Claude là AI
  // chính, chọn model theo nhiệm vụ; Groq miễn phí + Gemini làm dự phòng khi Claude lỗi).
  // Cần ít nhất một trong ba key.
  const geminiKey = process.env.GEMINI_API_KEY
  const groqKey = hasGroqKey()
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  if (!geminiKey && !groqKey && !anthropicKey) {
    return reject(
      {
        error: {
          message: 'Server chưa cấu hình GEMINI_API_KEY, GROQ_API_KEY hoặc ANTHROPIC_API_KEY',
        },
      },
      500,
    )
  }

  // ── Giới hạn lượt dùng ở SERVER (theo gói Free/Pro) ──────────────────────────
  // Server đếm authoritative trong daily_usage → client không tự vượt giới hạn được.
  const gate = await checkAndConsumeActorUsage(actor, mode, clientIp)
  if (!gate.ok) {
    logSecurityEvent('USAGE_LIMIT', clientIp, { path: '/api/agent', mode })
    // `guestTrialExhausted` để giao diện hiện lời mời ĐĂNG KÝ (khách) thay vì lời nhắn
    // "mai quay lại" / mời nâng cấp gói (người đã đăng nhập) — hai tình huống khác hẳn nhau.
    return reject(
      { error: { message: gate.message }, guestTrialExhausted: gate.guestTrialExhausted },
      429,
    )
  }

  // ── Lớp nhận biết khủng hoảng (safetyGuard.ts, chung với Bạn Đồng Hành) ───────
  // Chạy trước mọi nhà cung cấp AI, trên chữ của người học. Bộ phân loại hỏng thì còn tầng từ khoá.
  // Bộ phân loại cũng gọi Claude nên dùng chung trần đồng thời với lời gọi gia sư.
  const safety = !learner.message
    ? null
    : anthropicKey
      ? await withConcurrencyLimit('anthropic', () =>
          assessSafety({ ...learner, anthropicApiKey: anthropicKey }),
        )
      : await assessSafety(learner)
  const notice =
    safety && safety.level !== 'none' ? buildSafetyNotice(safety.level, safety.category) : null
  // Mọi phản hồi từ đây trở đi, kể cả báo lỗi, đều kèm thẻ số hỗ trợ khi có dấu hiệu.
  const reply = (body: Record<string, unknown>, status: number) =>
    jsonResponse(notice ? { ...body, safety: notice } : body, status, allHeaders)

  if (notice?.level === 'imminent') {
    // Không gọi AI sinh lời nên không tính lượt, như /api/companion. Các màn này hiện chữ thường.
    await refundActorUsage(actor, mode, gate.day, clientIp)
    const text = IMMINENT_SAFETY_REPLY.replaceAll('**', '')
    // Màn chấm điểm chờ JSON có điểm số: không dựng điểm giả, đi đường báo lỗi vì các
    // màn chấm hiện nguyên văn lời của server ở đó.
    return task === 'grade'
      ? reply({ error: { message: text } }, 422)
      : reply({ content: [{ type: 'text', text }] }, 200)
  }

  // Guardrail cố định + chỉ dẫn của chế độ, cả hai do server giữ. Có dấu hiệu khủng hoảng thì
  // lượt trò chuyện thêm lời dặn; lượt chấm vẫn chấm, thẻ hỗ trợ đi kèm.
  const system =
    SYSTEM_GUARDRAIL +
    resolved.prompt.system +
    (notice && task === 'converse' ? agentSafetyGuidance(notice.category) : '')

  // ── Nhánh Anthropic (AI chính — model theo nhiệm vụ, xem aiConfig.ts) ─────────
  if (anthropicKey) {
    // Còn Groq/Gemini dự phòng → lỗi thì thử tiếp. Không còn → hoàn lượt + báo lỗi rõ ràng.
    const canFallback = Boolean(groqKey || geminiKey)
    const route = getAnthropicRoute(task)

    log.debug(
      `gọi Anthropic bắt đầu, mode=${mode}, task=${task}, model=${route.model}, schema=${outputSchemaName ?? '-'}`,
    )
    const anthropicResult = await withConcurrencyLimit('anthropic', () =>
      callAnthropicText({
        apiKey: anthropicKey,
        route,
        system,
        messages: sanitizedMessages,
        outputSchema: outputSchemaName ? getGradingSchema(outputSchemaName) : undefined,
      }),
    )
    recordLatency('ai_anthropic_ms', anthropicResult.latencyMs)
    incrementCounter(
      anthropicResult.kind === 'api_error'
        ? `ai_anthropic_status_${anthropicResult.status}`
        : anthropicResult.kind === 'unusable'
          ? `ai_anthropic_unusable_${anthropicResult.reason}`
          : `ai_anthropic_${anthropicResult.kind}`,
    )
    // Ghi chi phí khi Anthropic ĐÃ trả lời (kể cả bị cắt/từ chối — token vẫn bị tính tiền).
    // Không await: đo đạc không được làm chậm câu trả lời.
    if (anthropicResult.kind === 'success' || anthropicResult.kind === 'unusable') {
      void recordAiTokenUsage({
        provider: 'anthropic',
        model: anthropicResult.model,
        mode,
        usage: anthropicResult.usage,
      })
    }

    if (anthropicResult.kind === 'success') {
      log.debug(`Anthropic xong sau ${anthropicResult.latencyMs}ms`)
      // Đúng format frontend (apps/dhcb/src/lib/ai.ts) đang đọc: data.content[0].text
      return reply({ content: [{ type: 'text', text: anthropicResult.text }] }, 200)
    }

    log.warn(`Anthropic ${describeAnthropicFailure(anthropicResult)}`)
    if (!canFallback) {
      await refundActorUsage(actor, mode, gate.day, clientIp)
      const refused = anthropicResult.kind === 'unusable' && anthropicResult.reason === 'refusal'
      return reply(
        { error: { message: refused ? MSG_AI_REFUSED : MSG_AI_BUSY } },
        anthropicFailureStatus(anthropicResult),
      )
    }
    log.warn('Anthropic lỗi — chuyển sang provider dự phòng (Groq/Gemini)')
  }

  // ── Nhánh Groq (dự phòng thứ nhất — FREE, API tương thích chuẩn OpenAI) ─────
  if (groqKey) {
    // Còn Gemini dự phòng → lỗi thì thử tiếp thay vì báo lỗi ngay. Khi KHÔNG còn provider nào
    // khác, giữ NGUYÊN status/hành vi gốc.
    const canFallback = Boolean(geminiKey)

    log.debug(`gọi Groq bắt đầu, mode=${mode}`)
    const groqResult = await withConcurrencyLimit('groq', () =>
      callGroqChatWithKeyPool(GROQ_CHAT_MODEL, system, sanitizedMessages, maxTokens, AI_TIMEOUT_MS),
    )
    recordLatency('ai_groq_ms', groqResult.latencyMs)
    incrementCounter(`ai_groq_${groqResult.kind}`)
    log.debug(`Groq xong sau ${groqResult.latencyMs}ms, kind=${groqResult.kind}`)

    if (groqResult.kind === 'network_error') {
      log.warn(`Groq lỗi mạng: ${groqResult.message}`)
      if (!canFallback) {
        await refundActorUsage(actor, mode, gate.day, clientIp)
        return reply({ error: { message: `Groq lỗi: ${groqResult.message.slice(0, 200)}` } }, 504)
      }
      log.warn('Groq lỗi — chuyển sang provider dự phòng (Gemini)')
    } else if (groqResult.kind === 'http_error') {
      if (!canFallback) {
        await refundActorUsage(actor, mode, gate.day, clientIp)
        return reply(
          {
            error: {
              message: `Groq lỗi (${groqResult.status}): ${groqResult.bodyText.slice(0, 200)}`,
            },
          },
          groqResult.status,
        )
      }
      log.warn('Groq lỗi — chuyển sang provider dự phòng (Gemini)')
    } else if (groqResult.kind === 'malformed_body') {
      // Groq trả 200 nhưng body hỏng (không phải JSON / thiếu field): người dùng KHÔNG nhận
      // được câu trả lời → phải hoàn lượt giống các nhánh lỗi khác.
      if (!canFallback) {
        await refundActorUsage(actor, mode, gate.day, clientIp)
        return reply({ error: { message: groqResult.message } }, 500)
      }
      log.warn(
        `Groq trả body hỏng (${groqResult.message}) — chuyển sang provider dự phòng (Gemini)`,
      )
    } else {
      // Ghi CHI PHÍ THẬT theo token (mục N4). Cố ý KHÔNG await — đo đạc không được làm chậm
      // câu trả lời, và recordAiTokenUsage() tự nuốt mọi lỗi bên trong.
      void recordAiTokenUsage({
        provider: 'groq',
        model: groqResult.model,
        mode,
        usage: groqResult.usage,
      })
      // Chuẩn hoá về đúng format Anthropic mà frontend (apps/dhcb/src/lib/ai.ts) đang đọc:
      // data.content[0].text
      return reply({ content: [{ type: 'text', text: groqResult.text }] }, 200)
    }
  }

  // ── Nhánh Gemini (cuối cùng — chỉ dùng khi Anthropic/Groq không có key hoặc đều lỗi)
  const geminiStartedAt = Date.now()
  log.debug(`gọi Gemini bắt đầu, mode=${mode}`)
  // callGemini() trả về text; token thật lấy qua callback onUsage (xem geminiApi.ts).
  let geminiUsage: AiTokenUsage | null = null
  try {
    const geminiText = await withConcurrencyLimit('gemini', () =>
      callGemini(
        geminiKey as string,
        GEMINI_CHAT_MODEL,
        system,
        sanitizedMessages as Array<{ role: 'user' | 'assistant'; content: string }>,
        maxTokens,
        undefined,
        (usage) => {
          geminiUsage = usage
        },
      ),
    )
    void recordAiTokenUsage({
      provider: 'gemini',
      model: GEMINI_CHAT_MODEL,
      mode,
      usage: geminiUsage,
    })
    recordLatency('ai_gemini_ms', Date.now() - geminiStartedAt)
    incrementCounter('ai_gemini_success')
    log.debug(`Gemini xong sau ${Date.now() - geminiStartedAt}ms`)
    return reply({ content: [{ type: 'text', text: geminiText }] }, 200)
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    // Gemini vẫn TÍNH TIỀN token khi đã trả body (vd body hợp lệ nhưng text rỗng → callGemini
    // ném lỗi). Ghi chi phí ở cả nhánh lỗi để số liệu không thiếu hụt; usage = null (lỗi mạng,
    // chưa có body) thì recordAiTokenUsage() tự bỏ qua.
    void recordAiTokenUsage({
      provider: 'gemini',
      model: GEMINI_CHAT_MODEL,
      mode,
      usage: geminiUsage,
    })
    recordLatency('ai_gemini_ms', Date.now() - geminiStartedAt)
    incrementCounter('ai_gemini_error')
    log.warn(`Gemini lỗi sau ${Date.now() - geminiStartedAt}ms: ${errMsg}`)
    await refundActorUsage(actor, mode, gate.day, clientIp)
    // Lỗi timeout (AbortController) → 504, còn lại 502 (lỗi từ nhà cung cấp), không phải 500 của ta.
    const isTimeout = /Hết thời gian chờ/.test(errMsg)
    return reply(
      { error: { message: `Gemini lỗi: ${errMsg.slice(0, 200)}` } },
      isTimeout ? 504 : 502,
    )
  }
}

// Dùng Edge Runtime — nhẹ, khởi động nhanh, đủ cho việc proxy 1 request
export const config = {
  runtime: 'edge',
}
