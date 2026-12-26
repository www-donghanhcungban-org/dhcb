import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Legal from './Legal'

vi.mock('../../components/Layout', () => ({ default: () => null }))

const html = (doc: 'privacy' | 'terms') => renderToStaticMarkup(<Legal doc={doc} />)

describe('trang chính sách', () => {
  it.each(['privacy', 'terms'] as const)('%s: không còn chỗ trống, có email liên hệ', (doc) => {
    const out = html(doc)
    expect(out).toContain('admin@donghanhcungban.org')
    expect(out).not.toMatch(/\[[^\]]+\]/)
    expect(out).toContain('16 tuổi')
  })

  it('quyền riêng tư nêu đủ các bên nhận dữ liệu chính', () => {
    for (const name of ['Anthropic', 'Groq', 'Azure', 'Cloudflare', 'SePay', 'Sentry']) {
      expect(html('privacy')).toContain(name)
    }
  })
})
