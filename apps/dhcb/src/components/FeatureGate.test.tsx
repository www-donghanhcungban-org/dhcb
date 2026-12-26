import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import FeatureGate from './FeatureGate'

const st = vi.hoisted(() => ({ lang: 'vi', bat: false }))
vi.mock('../context/useLang', () => ({ useLang: () => ({ lang: st.lang }) }))
vi.mock('../lib/planFeatures', () => ({ isFeatureOnForAnyPlan: () => st.bat }))

const ve = () =>
  renderToStaticMarkup(
    <MemoryRouter>
      <FeatureGate featureKey="chat">
        <p>nội dung</p>
      </FeatureGate>
    </MemoryRouter>,
  )

beforeEach(() => {
  st.lang = 'vi'
  st.bat = false
})

describe('FeatureGate', () => {
  it('admin tắt tính năng → báo tạm tắt, lối về trang chủ, không mời nâng cấp', () => {
    const html = ve()
    expect(html).not.toContain('nội dung')
    expect(html).toContain('Tính năng đang tạm tắt')
    expect(html).toContain('Về trang chủ')
    expect(html).not.toMatch(/nâng cấp|gói|VIP/i)
  })

  it('bản tiếng Anh', () => {
    st.lang = 'en'
    const html = ve()
    expect(html).toContain('This feature is temporarily off')
    expect(html).not.toMatch(/upgrade|plan/i)
  })

  it('đang bật → hiện nội dung', () => {
    st.bat = true
    expect(ve()).toContain('nội dung')
  })
})
