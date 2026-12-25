// packages/core-contracts/debateTopics.ts — Chủ đề tranh biện do mã đặt sẵn. Tách khỏi debateArena.ts
// để client dùng mà không kéo zod vào gói tải.

/** Chủ đề của nút "Bắt đầu Tranh biện". */
export const DEFAULT_DEBATE_TOPIC = {
  topicId: 'ai-ethics-1',
  motion:
    'This house believes that AI development should require mandatory government ethical auditing.',
  category: 'technology',
  difficulty: 'advanced_c1',
} as const

export const SAMPLE_DEBATE_TOPICS = [
  {
    topicId: 'ai-ethics',
    motion: 'AI systems must undergo mandatory ethical auditing before deployment.',
    category: 'technology',
    difficulty: 'advanced_c1',
  },
  {
    topicId: 'ubi-economic',
    motion: 'Universal Basic Income is essential in an automated economy.',
    category: 'economics',
    difficulty: 'advanced_c1',
  },
  {
    topicId: 'remote-work',
    motion: 'Full remote work is more beneficial for long-term career growth than office work.',
    category: 'education',
    difficulty: 'intermediate_b2',
  },
] as const

/** Kiến nghị tạm khi phiên cũ đã hết hạn. */
export const ADHOC_DEBATE_MOTION = 'Debate motion'

const OWN_MOTIONS = new Set<string>([
  ADHOC_DEBATE_MOTION,
  ...[DEFAULT_DEBATE_TOPIC, ...SAMPLE_DEBATE_TOPICS].map((t) => t.motion),
])

/** `false` = chủ đề do người dùng tự đặt, tức là chữ của họ: phải qua lớp an toàn. */
export const isOwnDebateMotion = (motion: string) => OWN_MOTIONS.has(motion)
