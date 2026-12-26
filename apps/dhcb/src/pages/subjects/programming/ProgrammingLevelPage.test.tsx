// Mọi bậc mở cho mọi tài khoản (docs/specs/2026-12-26-mien-phi-va-dong-gop.md AC-1).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { getProgrammingLevel } from '@dhcb/subject-programming/curriculum'
import { buildSlugSegment } from '@core/slug'
import ProgrammingLevelPage from './ProgrammingLevelPage'

vi.mock('../../../components/Layout', () => ({ default: () => null }))
// Tiến độ đọc từ server — test này chỉ quan tâm ca "chưa học gì".
vi.mock('../../../lib/programmingProgress', async () => {
  const thuc = await vi.importActual<typeof import('../../../lib/programmingProgress')>(
    '../../../lib/programmingProgress',
  )
  return { ...thuc, fetchProgress: () => Promise.resolve([]) }
})

vi.mock('../../../context/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1', plan: 'free' }, loading: false }),
}))

function render(levelId: string) {
  const level = getProgrammingLevel(levelId)
  const doan = level ? buildSlugSegment(level.id, level.name) : levelId
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/lap-trinh/${doan}`]}>
      <Routes>
        <Route path="/lap-trinh/:levelId" element={<ProgrammingLevelPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe('ProgrammingLevelPage — mọi bậc đều mở', () => {
  it.each(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])(
    'free chưa học gì vào %s: có nút học bài, không câu nào nói khoá hay VIP',
    (bac) => {
      const html = render(bac)
      expect(html).toContain('Học bài:')
      expect(html).not.toContain('Bậc này chưa mở')
      expect(html).not.toContain('nữa là mở')
      expect(html).not.toContain('VIP')
    },
  )
})
