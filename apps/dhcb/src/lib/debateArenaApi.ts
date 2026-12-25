import { getAuthHeader } from '@core/authHeader'
import { safetyReader } from './safetyNotice'
// apps/dhcb/src/lib/debateArenaApi.ts — Client API cho Đấu trường Tranh biện AI V5.
import type { CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import type {
  DebateSessionConfig,
  DebateSessionState,
  DebateTurn,
  DebateRubricScore,
} from '@dhcb/core-contracts/debateArena'

export async function fetchDebateTopics(): Promise<
  Array<{
    topicId: string
    motion: string
    category: 'technology' | 'economics' | 'education' | 'philosophy' | 'environment'
    difficulty: 'intermediate_b2' | 'advanced_c1' | 'mastery_c2'
  }>
> {
  const res = await fetch('/api/debate-arena', {
    headers: {
      ...getAuthHeader(),
    },
  })

  if (!res.ok) {
    throw new Error(`Lỗi tải danh sách chủ đề tranh biện: ${res.status}`)
  }

  const data = await res.json()
  return data.topics
}

export async function createDebateSessionApi(
  config: DebateSessionConfig,
): Promise<DebateSessionState> {
  const readSafety = safetyReader()
  const res = await fetch('/api/debate-arena?action=create_session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader(),
    },
    body: JSON.stringify({ config }),
  })

  if (!res.ok) {
    throw new Error(`Lỗi khởi tạo phiên tranh biện: ${res.status}`)
  }

  const data = await res.json()
  readSafety(data)
  return data.session
}

/**
 * Ghép phiên máy chủ vừa trả với các lượt đang hiện. Máy chủ không lưu lời người học ở lượt nguy cấp,
 * nên lượt đó chỉ còn ở máy: giữ nguyên chỗ để câu vừa tâm sự không biến mất trước mắt họ.
 */
export function keepLocalTurns(shown: DebateTurn[], fromServer: DebateTurn[]): DebateTurn[] {
  const merged = [...fromServer]
  let next = 0
  for (const turn of shown) {
    const at = merged.findIndex((t) => t.id === turn.id)
    if (at >= 0) next = at + 1
    else if (turn.isSupport) merged.splice(next++, 0, turn)
  }
  return merged
}

/** `onSafety`: nhận thẻ thay cho hộp chung, kể cả khi lượt hỏng. Không truyền thì thẻ hiện ở hộp chung. */
export async function submitDebateTurnApi(
  params: { sessionId: string; content: string },
  onSafety?: (notice: CompanionSafetyNotice) => void,
): Promise<{
  userTurn: DebateTurn
  aiTurn: DebateTurn
  session: DebateSessionState
}> {
  const readSafety = safetyReader(onSafety)
  let res: Response
  try {
    res = await fetch('/api/debate-arena?action=submit_turn', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(params),
    })
  } catch {
    throw new Error('Chưa gửi được. Kiểm tra kết nối rồi gửi lại nhé.')
  }

  // Phản hồi lỗi cũng có thể kèm thẻ số hỗ trợ và lời nhắn cho người học (hết lượt, AI đang bận).
  let data
  try {
    data = await res.json()
  } catch {
    // Body không phải JSON: rơi xuống báo lỗi chung.
  }
  readSafety(data)
  if (!res.ok || !data) {
    const forLearner = res.status === 429 || res.status === 503
    throw new Error((forLearner && data?.error) || `Lỗi gửi lượt tranh biện: ${res.status}`)
  }
  return data
}

export async function evaluateDebateMatchApi(sessionId: string): Promise<DebateRubricScore> {
  const res = await fetch('/api/debate-arena?action=evaluate_match', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader(),
    },
    body: JSON.stringify({ sessionId }),
  })

  if (!res.ok) {
    throw new Error(`Lỗi chấm điểm trận tranh biện: ${res.status}`)
  }

  const data = await res.json()
  return data.rubric
}
