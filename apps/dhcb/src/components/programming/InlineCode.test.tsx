import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import InlineCode from './InlineCode'

describe('InlineCode', () => {
  it('đổi `x` thành <code>, giữ chữ xung quanh và dấu lẻ cặp', () => {
    const html = renderToStaticMarkup(<InlineCode text="Dùng `EXPLAIN` cho `user_id` và ` lẻ" />)
    expect(html).toContain('>EXPLAIN</code>')
    expect(html).toContain('>user_id</code>')
    expect(html).toContain(' và ` lẻ')
    expect(html).not.toContain('`EXPLAIN`')
  })
})
