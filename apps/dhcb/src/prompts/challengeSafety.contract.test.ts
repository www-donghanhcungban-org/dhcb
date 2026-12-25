// Hợp đồng giữa prompt Thử thách 1 phút và lớp an toàn ở server: server lấy lời người học từ
// giữa hai dấu """ của prompt. Đổi khuôn prompt mà quên phía kia thì test này đỏ.
import { describe, expect, it } from 'vitest'
import { extractLearnerText } from '@dhcb/core-ai/agentSafety'
import { prefilterCrisis } from '@dhcb/core-ai/safetyGuard'
import { CHALLENGE_TOPICS } from '../data/challengeTopics'
import { challengeFeedbackSystemPrompt } from './challenge'

const learnerText = (transcript: string, dir: 'A' | 'B', topic = CHALLENGE_TOPICS[0]!) =>
  extractLearnerText({
    messages: [],
    system: challengeFeedbackSystemPrompt(transcript, topic, dir),
    task: 'grade',
    outputSchema: 'challenge_feedback',
  }).message

describe.each(['A', 'B'] as const)('prompt thử thách, chiều %s', (dir) => {
  it('server lấy đúng và chỉ đúng bản ghi lời nói', () => {
    expect(learnerText('I said "hello" to """my""" friend', dir)).toBe(
      'I said "hello" to """my""" friend',
    )
  })

  it('không chủ đề nào tự làm lớp từ khoá báo nhầm', () => {
    for (const topic of CHALLENGE_TOPICS) {
      expect(prefilterCrisis(learnerText('I like it', dir, topic))).toBeNull()
    }
  })
})
