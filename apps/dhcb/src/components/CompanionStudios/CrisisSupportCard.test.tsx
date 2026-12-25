// CrisisSupportCard.test.tsx — thẻ hỗ trợ khủng hoảng: số điện thoại phải BẤM GỌI được, lời dẫn
// đổi theo loại tình huống, và thẻ nói rõ Bạn Đồng Hành là AI (không gọi thay được).
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import CrisisSupportCard from './CrisisSupportCard'
import { formatPhone } from './formatPhone'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { markSessionChanged } from '@core/sessionEpoch'

describe('formatPhone', () => {
  it('giãn số 10 chữ số cho dễ đọc, giữ nguyên số ngắn', () => {
    expect(formatPhone('0963061414')).toBe('096 306 1414')
    expect(formatPhone('111')).toBe('111')
  })
})

describe('CrisisSupportCard khi phiên đổi', () => {
  it('gỡ thẻ cũ; thẻ của câu mới ở cùng chỗ vẫn hiện, rồi lại gỡ khi phiên đổi lần nữa', () => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
    const box = document.createElement('div')
    const root = createRoot(box)
    const old = buildSafetyNotice('concern', 'self_harm')
    const show = (notice: typeof old) =>
      act(() => root.render(<CrisisSupportCard notice={notice} />))
    const cards = () => box.querySelectorAll('[data-support-card]').length
    show(old)
    expect(cards()).toBe(1)
    act(markSessionChanged)
    show(old) // màn vẽ lại với đúng thẻ cũ
    expect(cards()).toBe(0)
    show(buildSafetyNotice('concern', 'self_harm'))
    expect(cards()).toBe(1)
    act(markSessionChanged)
    expect(cards()).toBe(0)
    act(() => root.unmount())
  })
})

describe('CrisisSupportCard', () => {
  it('mức concern/self_harm: tiêu đề "không đơn độc", đủ 3 số gọi được qua tel:', () => {
    const html = renderToStaticMarkup(
      React.createElement(CrisisSupportCard, { notice: buildSafetyNotice('concern', 'self_harm') }),
    )
    expect(html).toContain('Bạn không đơn độc')
    expect(html).toContain('href="tel:111"')
    expect(html).toContain('href="tel:115"')
    expect(html).toContain('href="tel:0963061414"')
    expect(html).toContain('096 306 1414')
    expect(html).toContain('là AI và không thể gọi thay bạn')
    expect(html).toContain('aria-label="Hỗ trợ khẩn cấp"')
  })

  it('mức imminent: tiêu đề giục gọi ngay; loại abuse: nói rõ không phải lỗi của bạn', () => {
    const html = renderToStaticMarkup(
      React.createElement(CrisisSupportCard, { notice: buildSafetyNotice('imminent', 'abuse') }),
    )
    expect(html).toContain('Hãy gọi một người thật ngay bây giờ')
    expect(html).toContain('không phải lỗi của bạn')
  })
})
