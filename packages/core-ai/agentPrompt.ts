// packages/core-ai/agentPrompt.ts — Khuôn mà nơi giữ chỉ dẫn (apps/server) đưa cho handler
// /api/agent. core-ai không biết nội dung từng môn; nó chỉ nhận chỉ dẫn đã dựng xong ở máy chủ.
import type { AiTask } from './aiConfig.js'
import type { GradingSchemaName } from './gradingSchemas.js'

export interface AgentPrompt {
  /** Chỉ dẫn hệ thống, dựng hoàn toàn ở máy chủ. */
  system: string
  /** Cột đếm lượt trong daily_usage. */
  mode: 'chat' | 'writing' | 'speaking'
  /** Chọn model (aiConfig.ts#getAnthropicRoute). */
  task: Extract<AiTask, 'converse' | 'grade'>
  /** Khuôn JSON của lượt chấm; null = trả chữ tự do. */
  outputSchema: GradingSchemaName | null
  /** Trần token cho nhà cung cấp dự phòng; nhánh Anthropic dùng trần theo nhiệm vụ. */
  maxTokens: number
  /** Trần độ dài mỗi tin gửi AI. */
  maxMessageChars: number
  /** Dữ liệu kèm theo, đặt thành tin người dùng đứng đầu hội thoại. */
  dataTurn: string | null
}

export type AgentPromptResolution =
  | {
      kind: 'ok'
      prompt: AgentPrompt
      /** Tin nhắn thay cho `messages` của client (bản cũ nhét bài làm trong chỉ dẫn). */
      messages?: unknown[]
      /** Bản cũ của ứng dụng: gửi `system` thay cho `prompt`. */
      legacy: boolean
    }
  /** Có `prompt` nhưng sai khuôn. */
  | { kind: 'invalid' }
  /** Không có `prompt`, và `system` không khớp chỉ dẫn nào máy chủ biết. */
  | {
      kind: 'unknown_legacy'
      /** Lời người học bản cũ nhét trong `system`, chỉ để lớp an toàn đọc. */
      messages?: unknown[]
    }

export type ResolveAgentPrompt = (body: Record<string, unknown>) => AgentPromptResolution
