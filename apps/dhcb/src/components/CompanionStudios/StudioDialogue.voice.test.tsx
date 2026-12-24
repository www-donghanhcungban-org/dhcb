// Màn giọng nói của Bạn Đồng Hành phải có thẻ số hỗ trợ: màn này chỉ hiện lượt mới nhất, không có
// chỗ nào khác để người dùng tìm lại số gọi.
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { buildSafetyNotice } from '@dhcb/core-contracts/companionSafety'
import StudioDialogue from './StudioDialogue'
import type { ChatMessage } from './studioTypes'

const noop = () => {}
const done = async () => {}

function voiceScreen(messages: ChatMessage[]) {
  const props: ComponentProps<typeof StudioDialogue> = {
    loading: false,
    messages,
    input: '',
    setInput: noop,
    selectedDomain: 'general',
    setSelectedDomain: noop,
    viewMode: 'voice',
    setViewMode: noop,
    embodimentMode: 'minimal',
    setEmbodimentMode: noop,
    voice: {
      state: 'idle',
      error: null,
      requesting: false,
      supported: true,
      start: noop,
      stop: noop,
      cancel: noop,
      stopSession: noop,
    },
    handleSend: done,
    handleConfirmAction: done,
    handleRejectAction: done,
    actionLoadingMap: {},
    setActiveContext: noop,
    getDomainLabel: () => 'Chung',
    portrait: 'An',
    onChoose: noop,
    saveFailed: false,
    inputRef: { current: null },
  }
  const box = document.createElement('div')
  box.innerHTML = renderToStaticMarkup(<StudioDialogue {...props} />)
  return box
}
const turn = (n: number, safety?: ChatMessage['safety']): ChatMessage[] => [
  { id: `u${n}`, sender: 'user', text: `câu ${n}`, timestamp: '2026-12-25T00:00:00Z' },
  {
    id: `b${n}`,
    sender: 'companion',
    text: `đáp ${n}`,
    timestamp: '2026-12-25T00:00:00Z',
    ...(safety ? { safety } : {}),
  },
]
const cardTitles = (box: HTMLElement) =>
  [...box.querySelectorAll('[data-support-card]')].map(
    (card) => card.firstElementChild!.textContent,
  )

describe('Đàm thoại giọng nói — thẻ số hỗ trợ', () => {
  it('lượt có thẻ: số gọi bấm được nằm dưới lời thoại', () => {
    const box = voiceScreen(turn(1, buildSafetyNotice('concern', 'self_harm')))
    expect(cardTitles(box)).toEqual(['Bạn không đơn độc — có người sẵn sàng nghe'])
    expect(box.querySelector('a[href="tel:111"]')).not.toBeNull()
    expect(box.textContent!.indexOf('Bạn không đơn độc')).toBeGreaterThan(
      box.textContent!.indexOf('đáp 1'),
    )
  })

  it('lượt thường kế tiếp không cuốn thẻ đi; có thẻ mới thì chỉ còn thẻ mới', () => {
    const first = turn(1, buildSafetyNotice('concern', 'self_harm'))
    expect(cardTitles(voiceScreen([...first, ...turn(2)]))).toHaveLength(1)
    const both = [...first, ...turn(2, buildSafetyNotice('imminent', 'self_harm'))]
    expect(cardTitles(voiceScreen(both))).toEqual(['Hãy gọi một người thật ngay bây giờ'])
  })

  it('không có lượt nào có dấu hiệu thì không có thẻ', () => {
    expect(cardTitles(voiceScreen(turn(1)))).toEqual([])
    expect(cardTitles(voiceScreen([]))).toEqual([])
  })
})
