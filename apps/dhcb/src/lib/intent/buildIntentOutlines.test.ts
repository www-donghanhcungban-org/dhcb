// Ý định cũ có thể còn bốn mã môn đã gỡ; không nạp lại nội dung của chúng.
import { describe, it, expect } from 'vitest'
import { buildIntentOutlines } from './buildIntentOutlines'
import type { LearnerIntent } from '@dhcb/core-contracts/learnerIntent'

function yDinh(subjectIds: LearnerIntent['subjectIds'], grade?: LearnerIntent['grade']) {
  return {
    schemaVersion: 1,
    subjectIds,
    ...(grade ? { grade } : {}),
    createdAt: 1,
    updatedAt: 1,
  } as LearnerIntent
}

describe('buildIntentOutlines — môn đã gỡ', () => {
  it('không dựng mục lục cho bốn môn cũ', async () => {
    const ids = ['mathematics', 'physics', 'chemistry', 'biology'] as const
    const cay = await buildIntentOutlines(yDinh([...ids]), 'u1', 'free')
    for (const id of ids) expect(cay.get(id)).toBeUndefined()
  })
})
