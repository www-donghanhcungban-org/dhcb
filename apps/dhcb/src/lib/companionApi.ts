import type { TurnHandle } from './voiceMetrics'
// apps/dhcb/src/lib/companionApi.ts — Client API wrapper for Companion Runtime and Proposed Actions
import { getAuthHeader } from '@core/authHeader'
import { onSessionChange } from '@core/sessionEpoch'
import type { ContextPackage } from '@dhcb/core-contracts/contextPackage'
import type { ProposedAction } from '@dhcb/core-contracts/proposedAction'
import type { InteractiveQuestion } from '@dhcb/core-contracts/interactiveQuestion'
import type { CompanionSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import { readSafetyNotice } from './safetyNotice'

export interface CompanionExecutionSummary {
  plannedSteps: number
  executedSteps: number
  pendingConfirmationSteps: number
  rejectedSteps: number
}

export interface CompanionResponse {
  isFallback?: boolean
  reply: string
  intent: string
  targetDomain: string
  contextPackage: ContextPackage
  proposedActions: ProposedAction[]
  executionSummary: CompanionExecutionSummary
  // Câu hỏi tick chọn kèm lượt trả lời — server luôn trả mảng, nhưng để optional để client vẫn
  // chạy được với bản server cũ chưa có trường này.
  interactiveQuestions?: InteractiveQuestion[]
  // Thẻ hỗ trợ khủng hoảng — chỉ có khi lớp an toàn ở server kết luận concern/imminent.
  safety?: CompanionSafetyNotice
}

export interface SendCompanionMessageParams {
  liveVoice?: boolean
  message: string
  intent?: string
  domain?: string
  tokenBudget?: number
  /** Phiên tạm: server không đọc ký ức/lịch sử và không lưu lượt này. */
  ephemeral?: boolean
}

export interface CompanionStreamCallbacks {
  onMeta?: (meta: { intent: string; targetDomain: string; contextPackage: ContextPackage }) => void
  onChunk?: (delta: string) => void
  onActions?: (actions: {
    proposedActions: ProposedAction[]
    executionSummary: CompanionExecutionSummary
  }) => void
  onQuestions?: (questions: InteractiveQuestion[]) => void
  // Sự kiện `safety` đến TRƯỚC chữ — hiện thẻ ngay, không chờ AI nói xong.
  onSafety?: (safety: CompanionSafetyNotice) => void
  // Chế độ tác tử (GĐ3): một công cụ vừa bắt đầu chạy — nhãn tiếng Việt kiểu "Đang xem tiến độ học…".
  onTool?: (label: string) => void
  onDone?: (response: CompanionResponse) => void
  onError?: (error: Error) => void
}

/**
 * Lỗi "đã huỷ" theo đúng chuẩn của `fetch` (`name === 'AbortError'`) — nơi gọi phân biệt được
 * "người dùng rời trang" với lỗi mạng thật, để im lặng thay vì hiện toast báo lỗi.
 */
function loiHuy(): Error {
  const err = new Error('Đã huỷ lượt gửi tới Bạn Đồng Hành')
  err.name = 'AbortError'
  return err
}

/**
 * Sends a message turn to the Multi-Domain Companion Runtime.
 */
export async function sendCompanionMessage(
  params: SendCompanionMessageParams,
): Promise<CompanionResponse> {
  const headers = await getAuthHeader()
  const res = await fetch('/api/companion', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  })

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({ error: `HTTP error ${res.status}` }))
    throw new Error(errorBody.error || `HTTP error ${res.status}`)
  }

  return res.json()
}

export interface CompanionStreamOptions {
  // [S10-1] Lượt gửi phải HUỶ ĐƯỢC: rời trang giữa lúc AI đang trả lời thì vòng đọc SSE phải
  // dừng ngay, không chạy tiếp tới `done` (nếu chạy tiếp, `onDone` của trang cũ sẽ gọi TTS và
  // AI cất tiếng ở trang kế — lỗi L1/AC-1 của đặc tả S10).
  readonly signal?: AbortSignal
  readonly isCurrent?: () => boolean
  readonly metrics?: TurnHandle
  /**
   * Nhận thẻ số hỗ trợ về SAU khi `signal` đã huỷ (đổi màn, rời trang, đóng hộp trợ giúp). Có hàm này
   * thì huỷ không ngắt kết nối ngay mà chờ thêm tối đa LATE_SAFETY_MS, và chỉ nghe đúng thẻ đó.
   */
  readonly onLateSafety?: (safety: CompanionSafetyNotice) => void
}

/** Bộ phân loại ở máy chủ chờ tối đa 8 giây; phần còn lại là cho mạng yếu. */
export const LATE_SAFETY_MS = 30_000

/**
 * Sends a message turn to the Multi-Domain Companion Runtime with real-time SSE streaming.
 */
export async function sendCompanionMessageStream(
  params: SendCompanionMessageParams,
  callbacks: CompanionStreamCallbacks,
  options?: CompanionStreamOptions,
): Promise<CompanionResponse> {
  const { signal, onLateSafety, isCurrent } = options ?? {}
  if (!signal || !onLateSafety) return streamCompanionTurn(params, callbacks, options)

  const connection = new AbortController()
  // Đăng xuất hay đổi tài khoản, dù còn ở trang hay đã rời: thẻ của người trước không được hiện.
  const stopWatchingSession = onSessionChange(() => connection.abort())
  let deadline: ReturnType<typeof setTimeout> | undefined
  const onLeave = () => {
    if (!connection.signal.aborted) deadline = setTimeout(() => connection.abort(), LATE_SAFETY_MS)
  }
  signal.addEventListener('abort', onLeave, { once: true })

  const lateSafety = (raw: unknown) => {
    const safety = readSafetyNotice(raw)
    if (!safety) return
    onLateSafety(safety)
    connection.abort()
  }
  // Máy chủ luôn gửi thẻ trước lời đáp: đã rời đi mà lời đáp bắt đầu về thì không còn gì để chờ.
  const whileHere =
    <Args extends unknown[]>(callback?: (...args: Args) => void) =>
    (...args: Args) => {
      if (connection.signal.aborted) return
      if (signal.aborted) connection.abort()
      else callback?.(...args)
    }
  try {
    const response = await streamCompanionTurn(
      params,
      {
        onMeta: (meta) => {
          if (!signal.aborted) callbacks.onMeta?.(meta)
        },
        onSafety: (safety) => {
          if (connection.signal.aborted) return // đã nhận thẻ, hoặc phiên đã đổi
          if (signal.aborted) lateSafety({ safety })
          else callbacks.onSafety?.(safety)
        },
        onDone: (response) => {
          if (signal.aborted && !connection.signal.aborted) lateSafety(response)
          whileHere(callbacks.onDone)(response)
        },
        onTool: whileHere(callbacks.onTool),
        onChunk: whileHere(callbacks.onChunk),
        onActions: whileHere(callbacks.onActions),
        onQuestions: whileHere(callbacks.onQuestions),
        onError: whileHere(callbacks.onError),
      },
      {
        ...options,
        signal: connection.signal,
        // Chỉ được hỏi trước khi gửi: rời đi lúc đó thì không gửi nữa.
        isCurrent: () => !signal.aborted && (isCurrent?.() ?? true),
      },
    )
    if (signal.aborted) throw loiHuy()
    return response
  } catch (error) {
    throw signal.aborted ? loiHuy() : error
  } finally {
    clearTimeout(deadline)
    stopWatchingSession()
    signal.removeEventListener('abort', onLeave)
  }
}

async function streamCompanionTurn(
  params: SendCompanionMessageParams,
  callbacks: CompanionStreamCallbacks,
  options?: CompanionStreamOptions,
): Promise<CompanionResponse> {
  const signal = options?.signal
  const assertRequestCurrent = () => {
    let current = true
    try {
      current = options?.isCurrent?.() ?? true
    } catch {
      current = false
    }
    if (signal?.aborted || !current) throw loiHuy()
  }
  assertRequestCurrent()
  const headers = await getAuthHeader()
  assertRequestCurrent()
  const request = options?.metrics?.request('companion')
  let res: Response
  try {
    res = await fetch('/api/companion', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...params, stream: true }),
      ...(signal ? { signal } : {}),
    })
  } catch (error) {
    request?.end(signal?.aborted ? 'cancelled' : 'error', signal?.aborted ? 'unknown' : 'network')
    throw error
  }
  request?.headers()

  if (!res.ok) {
    request?.end('error', 'http')
    const errorBody = await res.json().catch(() => ({ error: `HTTP error ${res.status}` }))
    // Lượt bị từ chối (hết lượt) vẫn có thể kèm thẻ số hỗ trợ.
    const safety = readSafetyNotice(errorBody)
    if (safety) callbacks.onSafety?.(safety)
    const err = new Error(errorBody.error || `HTTP error ${res.status}`)
    callbacks.onError?.(err)
    throw err
  }

  if (!res.body) {
    request?.end('error', 'invalid_response')
    throw new Error('Response body is missing')
  }

  const reader = res.body.getReader()
  // Huỷ là phải nhả luôn kết nối: `reader.cancel()` đóng stream phía client, đồng thời làm
  // `reader.read()` đang chờ trả về ngay để vòng lặp dưới thoát được.
  const onAbort = () => {
    void reader.cancel().catch(() => {})
  }
  signal?.addEventListener('abort', onAbort, { once: true })

  const decoder = new TextDecoder()
  let buffer = ''
  let finalResponse: CompanionResponse | null = null
  let isStreaming = true
  try {
    while (isStreaming) {
      const { done, value } = await reader.read()
      // Kiểm cờ huỷ NGAY sau mỗi lượt đọc, TRƯỚC khi gọi bất kỳ callback nào — trang đã rời
      // thì không được chạm vào state của nó nữa.
      if (signal?.aborted) throw loiHuy()
      if (done) {
        isStreaming = false
        break
      }

      if (value.byteLength > 0) request?.firstBodyChunk()
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split('\n\n')
      buffer = parts.pop() || ''

      for (const part of parts) {
        if (!part.trim()) continue
        const lines = part.split('\n')
        let eventType = 'message'
        let dataText = ''

        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventType = line.slice(6).trim()
          } else if (line.startsWith('data:')) {
            dataText = line.slice(5).trim()
          }
        }

        if (!dataText) continue
        try {
          const parsed = JSON.parse(dataText)
          if (eventType === 'meta') {
            callbacks.onMeta?.(parsed)
          } else if (eventType === 'chunk') {
            callbacks.onChunk?.(parsed.delta)
          } else if (eventType === 'actions') {
            callbacks.onActions?.(parsed)
          } else if (eventType === 'questions') {
            callbacks.onQuestions?.(parsed.interactiveQuestions)
          } else if (eventType === 'safety') {
            callbacks.onSafety?.(parsed.safety)
          } else if (eventType === 'tool') {
            if (typeof parsed.label === 'string') callbacks.onTool?.(parsed.label)
          } else if (eventType === 'done') {
            finalResponse = parsed as CompanionResponse
            options?.metrics?.textReady('assistant')
            callbacks.onDone?.(finalResponse)
          } else if (eventType === 'error') {
            request?.end('error', 'invalid_response')
            const err = new Error(parsed.message || parsed.error || 'SSE Error')
            callbacks.onError?.(err)
            throw err
          }
        } catch {
          // Ignore parse errors on partial chunks
        }
      }
    }
  } catch (error) {
    request?.end(signal?.aborted ? 'cancelled' : 'error', signal?.aborted ? 'unknown' : 'network')
    throw error
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }

  if (!finalResponse) {
    request?.end('error', 'invalid_response')
    throw new Error('Stream ended without completion event')
  }

  request?.end('ok')
  return finalResponse
}

export interface CompanionHistoryMessage {
  id: string
  role: 'user' | 'companion'
  content: string
  domain?: string
  intent?: string
  createdAt: string
}

/**
 * Nạp lại hội thoại đã lưu để mở trang là thấy lại cuộc trò chuyện trước đó.
 */
export async function fetchCompanionHistory(options?: {
  signal?: AbortSignal
}): Promise<CompanionHistoryMessage[]> {
  const headers = await getAuthHeader()
  const res = await fetch('/api/companion', {
    headers,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({ error: `HTTP error ${res.status}` }))
    throw new Error(errorBody.error || `HTTP error ${res.status}`)
  }
  const data = await res.json()
  return Array.isArray(data.messages) ? data.messages : []
}

/**
 * List proposed actions for the authenticated person.
 */
export async function listProposedActions(
  status?: 'pending' | 'confirmed' | 'rejected' | 'committed',
): Promise<ProposedAction[]> {
  const url = new URL(window.location.origin + '/api/proposed-actions')
  if (status) {
    url.searchParams.set('status', status)
  }

  const headers = await getAuthHeader()
  const res = await fetch(url.toString(), { headers })
  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({ error: `HTTP error ${res.status}` }))
    throw new Error(errorBody.error || `HTTP error ${res.status}`)
  }

  const data = await res.json()
  return data.actions
}

/**
 * Confirm a pending proposed action.
 */
export async function confirmProposedAction(
  id: string,
  expectedVersion: number,
): Promise<{ action: ProposedAction }> {
  const headers = await getAuthHeader()
  const res = await fetch('/api/proposed-actions', {
    method: 'PATCH',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      action: 'confirm',
      id,
      expectedVersion,
    }),
  })

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({ error: `HTTP error ${res.status}` }))
    throw new Error(errorBody.error || `HTTP error ${res.status}`)
  }

  return res.json()
}

/**
 * Reject a pending proposed action.
 */
export async function rejectProposedAction(
  id: string,
  expectedVersion: number,
  reason?: string,
): Promise<{ action: ProposedAction }> {
  const headers = await getAuthHeader()
  const res = await fetch('/api/proposed-actions', {
    method: 'PATCH',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      action: 'reject',
      id,
      expectedVersion,
      ...(reason ? { reason } : {}),
    }),
  })

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({ error: `HTTP error ${res.status}` }))
    throw new Error(errorBody.error || `HTTP error ${res.status}`)
  }

  return res.json()
}
