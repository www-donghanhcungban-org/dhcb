// Điều phối quyền phát/thu trong bài, độc lập với bộ tổng hợp giọng và các adapter.
const lessonAudioOwners = new Set<symbol>()

/** Một chuỗi nghe hoặc lượt thu âm/trả lời giữ chỗ cả khi chưa có tiếng. */
export function holdLessonAudio(): () => void {
  const owner = Symbol()
  lessonAudioOwners.add(owner)
  return () => {
    lessonAudioOwners.delete(owner)
  }
}

export function lessonHasAudioOwner(): boolean {
  return lessonAudioOwners.size > 0
}
