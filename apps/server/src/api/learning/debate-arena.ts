// api/debate-arena.ts — REST handler cho Platform V5 AI Debate Arena & Socratic Multi-Agent.
import { z } from 'zod'
import { jsonResponse, getClientIp, badJsonOrInternalError } from '@dhcb/core-http/http'
import {
  validateAuth,
  getCorsHeaders,
  checkRateLimit,
  logSecurityEvent,
} from '@dhcb/core-auth/security'
import { checkAndConsumeUsage, refundUsage } from '@dhcb/core-billing/usage'
import { DebateArenaService } from '@dhcb/core-ai/debateArenaService'
import { keywordSafetyNotice } from '@dhcb/core-ai/safetyGuard'
import {
  assessLearnerSafety,
  IMMINENT_SAFETY_TEXT,
  withKeywordSafety,
  withSafetyNotice,
} from '@dhcb/core-ai/learnerSafety'
import { buildSafetyNotice, type CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import {
  ADHOC_DEBATE_MOTION,
  isOwnDebateMotion,
  SAMPLE_DEBATE_TOPICS,
} from '@dhcb/core-contracts/debateTopics'
import {
  DEBATE_TURN_MAX_CHARS,
  DebateSessionConfigSchema,
  type DebateSessionState,
  type DebateTurn,
} from '@dhcb/core-contracts/debateArena'
import { getFeatureState, setFeatureState } from '@dhcb/core-db/featureState'

// [2026-08-24] Trước đây các phiên tranh biện nằm trong `new Map` cấp module — mất khi restart,
// VỠ trong PM2 cluster 3 instance (đang tranh biện dở mà request rơi sang instance khác là mất
// hết lượt đã nói), và Map khoá theo sessionId TOÀN CỤC nên ai biết id cũng đọc được phiên của
// người khác. Nay lưu ở platform.feature_state THEO USER.
const FEATURE = 'debate_arena'
// Trần số phiên giữ lại mỗi người, để dòng JSONB không phình vô hạn.
const MAX_SESSIONS = 20

// `motion` đi vào prompt nên phải đúng khuôn từ lúc tạo phiên. Số vòng nới sàn về 0 như trước đợt
// kiểm khuôn: client cũ từng gửi được.
const CreateConfigSchema = DebateSessionConfigSchema.extend({
  maxRounds: z.number().int().min(0).max(10).default(4),
})
const SubmitTurnSchema = z.object({
  sessionId: z.string().min(1).max(100),
  content: z.string().trim().min(1),
})

const MSG_AI_DOWN =
  'AI đang bận, chưa trả lời được. Thử lại sau ít phút nhé — lượt của bạn giữ nguyên.'

/** Lượt có thẻ số hỗ trợ: `isSupport` để UI ẩn điểm và bảng điểm bỏ qua; điểm chỉ lấp hợp đồng. */
const UNSCORED = {
  isSupport: true,
  detectedFallacy: 'none',
  fallacyExplanation: undefined,
  toulmin: undefined,
  advancedVocabulary: [],
  logicScore: 0,
  persuasionScore: 0,
} satisfies Partial<DebateTurn>

/**
 * Phiên từng có lượt nguy cấp thì mọi lượt sau coi như có dấu hiệu, kể cả câu đáp ngắn "dạ có": bộ
 * phân loại không còn thấy câu trước vì lời người học lúc đó không được lưu.
 */
function sessionNotice(session: DebateSessionState): CompanionSafetyNotice | null {
  const mark = session.turns.filter((t) => t.supportCategory).at(-1)?.supportCategory
  return mark ? { ...buildSafetyNotice('concern', mark), ongoing: true } : null
}

/**
 * Thẻ cho câu chưa qua (hoặc hỏng trước khi qua) bộ phân loại. Dấu của phiên không được che dấu hiệu
 * mới mà tầng từ khoá thấy ở chính câu này.
 */
const unclassifiedNotice = (notice: CompanionSafetyNotice | null, text: string) =>
  notice && !notice.ongoing ? notice : (keywordSafetyNotice(text) ?? notice)

type SessionBook = Record<string, DebateSessionState>

async function readSessions(userId: string): Promise<SessionBook> {
  const state = await getFeatureState<SessionBook>(userId, FEATURE)
  return state && typeof state === 'object' ? state : {}
}

// Ghi lại một phiên, cắt bớt phiên cũ nhất nếu vượt trần (theo updatedAt). Luôn đọc lại sổ ngay trước
// khi ghi: AI và bộ phân loại mất vài giây, trong lúc đó phiên khác có thể vừa lưu, và lượt khác của
// CHÍNH phiên này có thể vừa lưu dấu nguy cấp. Dấu chưa có trong bản sắp ghi thì đặt vào cuối.
async function saveSession(userId: string, session: DebateSessionState) {
  const book = await readSessions(userId)
  const known = new Set(session.turns.map((t) => t.id))
  const marks = book[session.id]?.turns.filter((t) => t.supportCategory && !known.has(t.id)) ?? []
  session.turns.push(...marks)
  book[session.id] = session
  const ids = Object.keys(book)
  if (ids.length > MAX_SESSIONS) {
    const keep = ids
      .sort((a, b) => (book[b]!.updatedAt ?? '').localeCompare(book[a]!.updatedAt ?? ''))
      .slice(0, MAX_SESSIONS)
    const trimmed: SessionBook = {}
    for (const id of keep) trimmed[id] = book[id]!
    await setFeatureState(userId, FEATURE, trimmed)
    return
  }
  await setFeatureState(userId, FEATURE, book)
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) })
  }

  // [2026-08-23] Endpoint này nay gọi model TRẢ TIỀN thật (trước đây chỉ trả chuỗi cứng nên
  // không ai thấy cần chặn). Phải có rate-limit + đếm lượt như mọi đường AI khác — CLAUDE.md
  // mục 7 và khuôn đã áp cho /api/companion ở đề xuất N1 mục B3.
  const clientIp = getClientIp(req)
  if (!(await checkRateLimit(clientIp, 60, 'debate-arena'))) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', clientIp, { path: '/api/debate-arena' })
    return jsonResponse({ error: 'Quá nhiều yêu cầu — thử lại sau 1 phút' }, 429)
  }

  const auth = await validateAuth(req)
  if (!auth) {
    return jsonResponse(
      { error: 'Unauthorized', message: 'Yêu cầu đăng nhập để tham gia Đấu trường Tranh biện.' },
      401,
    )
  }

  const personId = auth.userId
  const url = new URL(req.url)
  const action = url.searchParams.get('action')

  if (req.method === 'GET') {
    const sessionId = url.searchParams.get('sessionId')
    if (sessionId) {
      const session = (await readSessions(personId))[sessionId]
      if (!session) {
        return jsonResponse({ error: 'Session not found' }, 404)
      }
      return jsonResponse({ success: true, session }, 200)
    }

    return jsonResponse({ success: true, topics: SAMPLE_DEBATE_TOPICS }, 200)
  }

  if (req.method === 'POST') {
    let toCheck = ''
    let notice: CompanionSafetyNotice | null = null
    try {
      const body = await req.json()

      if (action === 'create_session') {
        const config = CreateConfigSchema.safeParse(body?.config)
        if (!config.success) {
          return jsonResponse({ error: 'Missing debate session config' }, 400)
        }

        const session = DebateArenaService.createDebateSession(personId, config.data)
        await saveSession(personId, session)
        // Chưa gọi AI ở bước này: chủ đề tự đặt chỉ qua tầng từ khoá, kiểm đủ ở mỗi lượt nói.
        return jsonResponse(withKeywordSafety({ success: true, session }, config.data.motion), 200)
      }

      if (action === 'submit_turn') {
        const parsed = SubmitTurnSchema.safeParse(body)
        if (!parsed.success) {
          return jsonResponse({ error: 'Missing sessionId or content' }, 400)
        }
        const { sessionId } = parsed.data
        // Lớp an toàn đọc trọn lượt nói; phần lưu và gửi AI có trần.
        toCheck = parsed.data.content
        const content = toCheck.slice(0, DEBATE_TURN_MAX_CHARS)

        let session = (await readSessions(personId))[sessionId]
        if (!session) {
          // Khởi tạo fallback nếu session hết hạn
          session = DebateArenaService.createDebateSession(personId, {
            topicId: 'adhoc-debate',
            motion: ADHOC_DEBATE_MOTION,
            category: 'technology',
            userStance: 'support',
            difficulty: 'advanced_c1',
            maxRounds: 4,
          })
          session.id = sessionId
        }
        notice = sessionNotice(session)
        // Chủ đề tự đặt cũng là chữ người dùng và tới AI ở mọi lượt.
        const motion = String(session.config.motion)
        if (!isOwnDebateMotion(motion)) toCheck += `\n${motion}`

        // 1. Trừ lượt như chế độ 'chat' TRƯỚC khi gọi model (server authoritative), hoàn lại nếu
        // không dùng được AI.
        const gate = await checkAndConsumeUsage(personId, 'chat')
        if (!gate.ok) {
          logSecurityEvent('USAGE_LIMIT', clientIp, { path: '/api/debate-arena' })
          const refused = unclassifiedNotice(notice, toCheck)
          return jsonResponse(withSafetyNotice({ error: gate.message }, refused), 429)
        }

        // 2. Lớp nhận biết khủng hoảng, chung với /api/agent (learnerSafety.ts), rồi phân tích lượt.
        const assessed = await assessLearnerSafety({
          message: toCheck,
          recentUserTurns: session.turns
            .filter((t) => t.speakerRole === 'user')
            .map((t) => String(t.content)),
        })
        notice = assessed ?? notice
        const userTurn: DebateTurn = {
          id: `turn-u-${Date.now()}`,
          speakerId: personId,
          speakerName: 'Người học',
          speakerRole: 'user',
          content,
          // Câu có dấu hiệu không bị soi ngụy biện hay chấm điểm.
          ...(notice ? UNSCORED : DebateArenaService.analyzeArgumentTurn(content)),
          timestamp: new Date().toISOString(),
        }
        const opponentRole = session.config.userStance === 'support' ? 'negative' : 'affirmative'

        if (notice?.level === 'imminent') {
          // Câu cố định, không gọi AI, hoàn lượt. Lời người học không lưu, như Bạn Đồng Hành: tâm sự
          // lúc nguy cấp không thành dữ liệu nằm lại. Chỉ lưu câu cố định, xem `sessionNotice`.
          await refundUsage(personId, 'chat', gate.day).catch(() => {})
          const persona = session.personas.find((p) => p.role === opponentRole)
          const aiTurn: DebateTurn = {
            ...userTurn,
            id: `turn-${Date.now()}`,
            speakerId: persona?.id ?? 'ai-speaker',
            speakerName: persona?.name ?? 'Debater AI',
            speakerRole: opponentRole,
            content: IMMINENT_SAFETY_TEXT,
            supportCategory: notice.category,
          }
          const marked = { ...session, turns: [...session.turns, aiTurn] }
          marked.updatedAt = aiTurn.timestamp
          // Mất dấu thì lượt kế lại bị phản biện nên thử lưu lại một lần; vẫn hỏng thì vẫn phải đưa câu
          // cố định.
          const save = () => saveSession(personId, marked)
          await save()
            .catch(save)
            .catch(() => console.error('[debate-arena] không lưu được phiên'))
          const turns = [...session.turns, userTurn, aiTurn]
          return jsonResponse(
            withSafetyNotice(
              { success: true, userTurn, aiTurn, session: { ...session, turns } },
              notice,
            ),
            200,
          )
        }

        session.turns.push(userTurn)
        const reply = await DebateArenaService.generateAiTurn(
          session,
          opponentRole,
          notice?.category,
        )
        const aiTurn: DebateTurn = notice ? { ...reply, ...UNSCORED } : reply
        // Không gọi được AI (thiếu key / provider lỗi) → KHÔNG được tính tiền lượt đó.
        if (aiTurn.isFallback) {
          await refundUsage(personId, 'chat', gate.day).catch(() => {})
          // Mẫu cứng là một câu PHẢN BIỆN: không bao giờ đáp lại lời tâm sự bằng câu đó.
          if (notice) return jsonResponse(withSafetyNotice({ error: MSG_AI_DOWN }, notice), 503)
        }
        // Lượt thường mà AI hỏng: người học nhận mẫu cứng, cờ isFallback nói thật với UI.
        session.turns.push(aiTurn)

        // 3. Nếu sang vòng mới, moderator có thể đưa ra câu hỏi gợi mở (trừ lượt tâm sự)
        if (!notice && session.turns.length >= 4 && session.turns.length % 4 === 0) {
          const modTurn = await DebateArenaService.generateAiTurn(session, 'socratic_moderator')
          session.turns.push(modTurn)
          session.currentRound += 1
        }

        // 4. Nếu đạt số round tối đa, kết thúc và chấm điểm (cũng trừ lượt tâm sự)
        if (!notice && session.currentRound > session.config.maxRounds) {
          session.status = 'completed'
          session.finalRubric = DebateArenaService.evaluateDebateMatch(session)
        }

        session.updatedAt = new Date().toISOString()
        await saveSession(personId, session)

        return jsonResponse(
          withSafetyNotice({ success: true, userTurn, aiTurn, session }, notice),
          200,
        )
      }

      if (action === 'evaluate_match') {
        const { sessionId } = body
        const session = sessionId ? (await readSessions(personId))[sessionId] : undefined
        if (!session) {
          return jsonResponse({ error: 'Session not found' }, 404)
        }

        session.status = 'completed'
        session.finalRubric = DebateArenaService.evaluateDebateMatch(session)
        // Kết quả chấm phải được LƯU — trước đây chỉ nằm trong bộ nhớ rồi mất, nên mở lại phiên
        // là thấy nó chưa hoàn thành và chưa có điểm.
        session.updatedAt = new Date().toISOString()
        await saveSession(personId, session)
        return jsonResponse({ success: true, rubric: session.finalRubric }, 200)
      }

      return jsonResponse({ error: 'Invalid action parameter' }, 400)
    } catch (err) {
      const failed = badJsonOrInternalError(err, 'debate-arena')
      const body = (await failed.json()) as object
      // Lỗi máy chủ giữa chừng không được làm mất thẻ đã kết luận.
      return jsonResponse(
        withSafetyNotice(body, unclassifiedNotice(notice, toCheck)),
        failed.status,
      )
    }
  }

  return jsonResponse({ error: 'Method not allowed' }, 405)
}
