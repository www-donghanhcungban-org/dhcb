// agentPrompts.ts — nơi DUY NHẤT dựng chỉ dẫn hệ thống cho /api/agent. Client gửi mã chế độ kèm
// tham số (packages/core-contracts/tutorPrompt.ts); mọi thứ quyết định AI làm gì nằm ở đây.
import type { AgentPrompt, AgentPromptResolution } from '@dhcb/core-ai/agentPrompt'
import { OPENING_USER_TURN } from '@dhcb/core-ai/anthropicClient'
import { TutorPromptSchema, type TutorPrompt } from '@dhcb/core-contracts/tutorPrompt'
import {
  chatFullEvaluationPrompt,
  chatSystemPrompt,
  interviewAnswerFeedbackPrompt,
  situationLabel,
  speakingFullEvaluationPrompt,
  speakingSystemPrompt,
  targetWordsTurn,
  writingSystemPrompt,
} from '@dhcb/subject-english/tutorPrompts'
import { challengeFeedbackSystemPrompt } from '@dhcb/subject-english/challengePrompt'
import { CHALLENGE_TOPICS } from '@dhcb/subject-english/challengeTopics'
import { pathCheckSystemPrompt } from '@dhcb/subject-programming/pathCheckPrompt'
import { resolveStage } from '@dhcb/subject-programming/learningPaths/pathStages'
import { stageHasQuiz } from '@dhcb/subject-programming/learningPaths/stageQuizzes'
import { legacyTranscript, recognizeLegacyRequest } from './agentLegacyPrompts.js'

const MAX_MESSAGE_CHARS = 2000
// Bản ghi thử thách là một tin duy nhất; giữ chỗ cho bài gõ tay dài như trước khi nó rời chỉ dẫn.
const MAX_CHALLENGE_CHARS = 5000

const CONVERSE = {
  task: 'converse',
  outputSchema: null,
  maxTokens: 1024,
  maxMessageChars: MAX_MESSAGE_CHARS,
  dataTurn: null,
} as const
const GRADE = {
  task: 'grade',
  maxTokens: 2048,
  maxMessageChars: MAX_MESSAGE_CHARS,
  dataTurn: null,
} as const

/** Dựng chỉ dẫn cho một yêu cầu đã kiểm. null = tham chiếu tới nội dung không có. */
export function buildAgentPrompt(p: TutorPrompt): AgentPrompt | null {
  switch (p.id) {
    case 'chat':
    case 'speaking': {
      const build = p.id === 'chat' ? chatSystemPrompt : speakingSystemPrompt
      const hasWords = p.targetWords.length > 0
      return {
        ...CONVERSE,
        mode: p.id,
        system: build(situationLabel(p.situation, p.dir), p.level, p.dir, hasWords, p.ageGroup),
        dataTurn: hasWords ? `${targetWordsTurn(p.targetWords)}\n${OPENING_USER_TURN}` : null,
      }
    }
    case 'chat_eval':
      return { ...GRADE, mode: 'chat', outputSchema: p.id, system: chatFullEvaluationPrompt(p.dir) }
    case 'speaking_eval':
      return {
        ...GRADE,
        mode: 'speaking',
        outputSchema: p.id,
        system: speakingFullEvaluationPrompt(p.dir),
      }
    case 'writing_eval':
      return {
        ...GRADE,
        mode: 'writing',
        outputSchema: p.id,
        system: writingSystemPrompt(p.dir, p.ageGroup),
      }
    case 'interview_feedback':
      return {
        ...GRADE,
        mode: 'speaking',
        outputSchema: p.id,
        maxTokens: 512,
        system: interviewAnswerFeedbackPrompt(p.dir),
      }
    case 'challenge_feedback': {
      const topic = CHALLENGE_TOPICS.find((t) => t.day === p.topicDay)
      if (!topic) return null
      return {
        ...GRADE,
        mode: 'chat',
        outputSchema: p.id,
        maxTokens: 1024,
        maxMessageChars: MAX_CHALLENGE_CHARS,
        system: challengeFeedbackSystemPrompt(topic, p.dir),
      }
    }
    case 'path_check': {
      const stage = stageHasQuiz(p.stageId) ? resolveStage(p.stageId) : undefined
      if (!stage) return null
      const topics = stage.modules.flatMap((m) => m.topics)
      return {
        ...CONVERSE,
        mode: 'chat',
        maxTokens: 400,
        system: pathCheckSystemPrompt(stage.name, topics),
      }
    }
  }
}

export function resolveAgentPrompt(body: Record<string, unknown>): AgentPromptResolution {
  if (body.prompt !== undefined) {
    const parsed = TutorPromptSchema.safeParse(body.prompt)
    const prompt = parsed.success ? buildAgentPrompt(parsed.data) : null
    return prompt ? { kind: 'ok', prompt, legacy: false } : { kind: 'invalid' }
  }
  // Bản ứng dụng cũ còn mở: chữ trong `system` chỉ dùng để NHẬN RA chế độ, không bao giờ tới AI.
  const known = recognizeLegacyRequest(body.system, (p) => buildAgentPrompt(p)?.system ?? null)
  const prompt = known ? buildAgentPrompt(known.prompt) : null
  if (!known || !prompt) {
    const said = legacyTranscript(body.system)
    return {
      kind: 'unknown_legacy',
      ...(said === null ? {} : { messages: [{ role: 'user', content: said }] }),
    }
  }
  return {
    kind: 'ok',
    prompt,
    legacy: true,
    ...(known.transcript === undefined
      ? {}
      : { messages: [{ role: 'user', content: known.transcript }] }),
  }
}
