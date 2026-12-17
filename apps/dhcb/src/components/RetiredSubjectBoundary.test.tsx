import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import RetiredSubjectBoundary from './RetiredSubjectBoundary'

vi.mock('./Layout', () => ({ default: () => <header /> }))
vi.mock('../lib/usePageTitle', () => ({ usePageTitle: () => {} }))

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('RetiredSubjectBoundary', () => {
  let root: Root | undefined
  let host: HTMLDivElement | undefined

  afterEach(() => {
    if (root) act(() => root?.unmount())
    host?.remove()
    root = undefined
    host = undefined
  })

  function render(path: string) {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    act(() => {
      root?.render(
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/goc-hoc-tap/:subjectId/*"
              element={
                <RetiredSubjectBoundary>
                  <p>Nội dung còn mở</p>
                </RetiredSubjectBoundary>
              }
            />
          </Routes>
        </MemoryRouter>,
      )
    })
    return host
  }

  it.each(['mathematics', 'physics', 'chemistry', 'biology'])(
    'môn %s không mở nội dung qua link cũ',
    (id) => {
      const page = render(`/goc-hoc-tap/${id}/bai-hoc/bai-cu`)
      expect(page.textContent).toContain('Môn học này không còn mở')
      expect(page.textContent).not.toContain('Nội dung còn mở')
      expect(page.querySelector('a')?.getAttribute('href')).toBe('/goc-hoc-tap')
    },
  )

  it.each(['english', 'programming'])('giữ tuyến của %s', (id) => {
    expect(render(`/goc-hoc-tap/${id}/on-tap`).textContent).toContain('Nội dung còn mở')
  })
})
