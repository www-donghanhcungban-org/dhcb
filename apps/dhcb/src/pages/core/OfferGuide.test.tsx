// OfferGuide.test.tsx — trang hướng dẫn đăng ký ưu đãi (/uu-dai/:id): các trạng thái tải/chưa có/
// hết ưu đãi/lỗi, nội dung tiếng Việt, và liên kết ra ngoài chỉ lấy từ danh mục chương trình.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { Guide, Offer } from '@dhcb/core-contracts/offers'
import OfferGuide from './OfferGuide'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../components/Layout', () => ({ default: () => null }))
vi.mock('../../context/useLang', () => ({ useLang: () => ({ lang: 'vi' }) }))

const offer: Offer = {
  id: 'cf',
  benefit: 'Up to $250,000 in credits',
  condition: 'Eligible startups',
  checkedAt: new Date().toISOString(),
  expiresAt: null,
}
const guide: Guide = {
  id: 'cf',
  summary: 'Tín dụng đám mây cho startup đủ điều kiện.',
  eligibility: ['Startup có website hoạt động'],
  steps: [
    { title: 'Mở trang chính thức', detail: 'Chọn nút đăng ký.' },
    { title: 'Điền hồ sơ', detail: 'Cung cấp thông tin công ty.' },
  ],
  documents: [],
  cautions: ['Đối chiếu lại điều kiện trước khi nộp.'],
  notStated: ['Trang chính thức chưa nêu rõ thời gian duyệt.'],
  generatedAt: '2026-12-14T02:00:00.000Z',
  basis: '0123456789abcdef',
}

let container: HTMLDivElement
let root: Root
const fetchMock = vi.fn()
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(status === 404 ? null : JSON.stringify(body), { status }))

async function render(path: string) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/uu-dai/:id" element={<OfferGuide />} />
          <Route path="/uu-dai" element={<p>Danh sách ưu đãi</p>} />
        </Routes>
      </MemoryRouter>,
    )
  })
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('Trang hướng dẫn đăng ký ưu đãi', () => {
  it('hiện nội dung tiếng Việt, ngày AI viết, cảnh báo phí và liên kết chính thức từ danh mục', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('guide=') ? json(guide) : json([offer]),
    )
    await render('/uu-dai/cf')
    expect(container.querySelector('h1')?.textContent).toContain('Hướng dẫn đăng ký Cloudflare')
    expect(container.textContent).toContain('Tín dụng đám mây cho startup đủ điều kiện.')
    expect(container.querySelectorAll('ol > li')).toHaveLength(2)
    expect(container.textContent).toContain('Trang chính thức chưa nêu rõ thời gian duyệt.')
    expect(container.textContent).toContain('Claude Sonnet')
    expect(container.textContent).toContain('Tránh phát sinh phí')
    expect(container.querySelector('[lang="vi"]')).not.toBeNull()
    // phần "Cần chuẩn bị" rỗng thì không hiện tiêu đề trống
    expect(container.textContent).not.toContain('Cần chuẩn bị')
    const link = [...container.querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Mở trang chính thức'),
    )
    expect(link?.getAttribute('href')).toBe('https://www.cloudflare.com/startups/')
    expect(link?.getAttribute('rel')).toContain('noopener')
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/offers', '/api/offers?guide=cf'])
  })

  it('chưa có hướng dẫn → báo đang chuẩn bị nhưng vẫn cho mở trang chính thức', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('guide=') ? json(null, 404) : json([offer]),
    )
    await render('/uu-dai/cf')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('đang được chuẩn bị')
    expect(container.textContent).toContain('Up to $250,000 in credits')
    expect(container.querySelector('a[href="https://www.cloudflare.com/startups/"]')).not.toBeNull()
  })

  it('ưu đãi không còn trong danh sách đã xác minh → không phát hướng dẫn cũ', async () => {
    fetchMock.mockImplementation(() => json([]))
    await render('/uu-dai/cf')
    expect(container.textContent).toContain('không còn trong danh sách đã xác minh')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('lỗi mạng → thông báo lỗi có nút thử lại, bấm thì tải lại', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    await render('/uu-dai/cf')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Không tải được')
    fetchMock.mockImplementation((url: string) =>
      url.includes('guide=') ? json(guide) : json([offer]),
    )
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[role="alert"] button')?.click()
    })
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(container.textContent).toContain('Các bước đăng ký')
  })

  it('mã chương trình lạ → về danh sách, không gọi API', async () => {
    await render('/uu-dai/khong-co')
    expect(container.textContent).toContain('Danh sách ưu đãi')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('dữ liệu máy chủ sai khuôn (có liên kết trong văn bản) → coi là lỗi, không hiển thị', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.includes('guide=')
        ? json({ ...guide, summary: 'Xem https://evil.example' })
        : json([offer]),
    )
    await render('/uu-dai/cf')
    expect(container.querySelector('[role="alert"]')).not.toBeNull()
    expect(container.textContent).not.toContain('evil.example')
  })
})
