// Mọi bậc mở cho mọi tài khoản (docs/specs/2026-12-26-mien-phi-va-dong-gop.md AC-1).
// Dự án không dùng @testing-library — render bằng `renderToStaticMarkup` như các test khác.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PROGRAMMING_LEVELS } from '@dhcb/subject-programming/curriculum'
import LevelMilestones from './LevelMilestones'

describe('LevelMilestones', () => {
  it('chưa học gì: đủ sáu bậc bấm được, chỉ bậc đang học có nhãn "bạn đang ở đây"', () => {
    const html = renderToStaticMarkup(
      <LevelMilestones
        levels={PROGRAMMING_LEVELS}
        progressOf={() => ({ done: 0, total: 5 })}
        onOpen={() => {}}
        currentLevelId="p1"
      />,
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const nut = [...doc.querySelectorAll('button')]
    expect(nut).toHaveLength(6)
    expect(nut.some((b) => b.disabled)).toBe(false)
    expect(html).not.toContain('đang khoá')
    expect(html.split('bạn đang ở đây')).toHaveLength(2)
  })
})
