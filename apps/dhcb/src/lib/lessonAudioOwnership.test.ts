import { expect, it } from 'vitest'
import { holdLessonAudio, lessonHasAudioOwner } from './lessonAudioOwnership'

it('dọn lượt cũ nhiều lần không thả quyền của lượt mới', () => {
  expect(lessonHasAudioOwner()).toBe(false)
  const old = holdLessonAudio()
  const next = holdLessonAudio()
  try {
    expect(lessonHasAudioOwner()).toBe(true)
    old()
    old()
    expect(lessonHasAudioOwner()).toBe(true)
    next()
    expect(lessonHasAudioOwner()).toBe(false)
  } finally {
    old()
    next()
  }
})
