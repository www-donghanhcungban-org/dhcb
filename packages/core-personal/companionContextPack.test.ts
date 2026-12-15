import { describe, expect, it } from 'vitest'
import type { ContextPackage } from '@dhcb/core-contracts/contextPackage'
import { packCompanionContext } from './companionContextPack.js'
import { buildCompanionSystemPrompt } from './companionPrompt.js'

type Item = ContextPackage['items'][number]
function item(content: string, role: 'user' | 'companion' | 'current' = 'current'): Item {
  return {
    content,
    sourceId: '00000000-0000-4000-8000-000000000001',
    sensitivity: 'personal',
    sourceType: role === 'current' ? 'current_request' : 'recent_episodic_context',
    provenance:
      role === 'current' ? 'user_input:current_turn' : 'companion_message:' + role + ':learning',
    tokenEstimate: Math.ceil(content.length / 3.5),
  }
}
const question = 'Luyện phát âm tiếng Anh bằng cách nghe thế nào?'
const details = [
  'Hãy chuẩn bị một khoảng thời gian yên tĩnh để bắt đầu.',
  'Đặt cuốn sổ lên bàn rồi viết ra điều khiến bản thân muốn duy trì thói quen học đều đặn mỗi ngày.',
  'Tìm một góc có ánh sáng dễ chịu và sắp xếp sách vở theo thứ tự sử dụng để tránh mất thời gian tìm kiếm.',
  'Khi luyện phát âm, nghe giọng mẫu rồi tự thu và đối chiếu từng âm cuối.',
  'Giữ buổi tập dưới 15 phút.',
  'Không cố đọc nhanh khi mới bắt đầu.',
  'Bạn có thể rủ một người quen cùng học và hẹn nhau vào lúc thuận tiện cho cả hai để duy trì động lực.',
  'Cuối tuần, hãy dành thời gian nhìn lại quá trình và đánh dấu những việc đã hoàn thành trong cuốn sổ.',
  'Bạn muốn bắt đầu ngay hôm nay chứ?',
]
function turns(query = question, answer = details.join(' '), count = 5) {
  return [
    item(query),
    ...Array.from({ length: count }, (_, i) => [
      item(
        'Mình học vào ' + ['thứ hai', 'thứ ba', 'thứ tư', 'thứ năm', 'thứ sáu'][i] + '.',
        'user',
      ),
      item(answer, 'companion'),
    ]).flat(),
  ]
}
describe('đóng gói sau cổng dữ liệu Companion', () => {
  it('giảm đầu vào ở hội thoại dài, giữ bằng chứng, thứ tự, lời người và hai lượt gần nhất', () => {
    const input = turns()
    const original = structuredClone(input)
    const before = packCompanionContext(input, true)
    const after = packCompanionContext(input)
    expect(input).toEqual(original)
    expect(after.messages.map((m) => m.role)).toEqual(before.messages.map((m) => m.role))
    expect(after.messages.slice(-5)).toEqual(before.messages.slice(-5))
    for (const [i, m] of after.messages.entries()) {
      if (m.role === 'user') expect(m).toEqual(before.messages[i])
      else for (const k of [0, 3, 4, 5, 8]) expect(m.content).toContain(details[k])
    }
    const system = buildCompanionSystemPrompt({
      now: new Date('2026-12-15T04:00Z'),
      contextBlocks: [],
      actionsSummary: '',
      domain: 'learning',
    })
    const size = (p: typeof before) =>
      system.length + p.messages.reduce((n, m) => n + m.content.length, 0)
    expect(size(after)).toBeLessThan(size(before) * 0.9)
  })
  it.each([
    'Nhắc lại nguyên văn cách luyện phát âm',
    'tiếp tục',
    'So sánh cách luyện phát âm',
    'repeat the pronunciation advice',
    'Học gì?',
    'Tôi muốn xem lịch học môn toán',
  ])('không đoán khi thiếu điểm khớp hoặc hỏi lại: %s', (q) => {
    const input = turns(q)
    expect(packCompanionContext(input)).toEqual(packCompanionContext(input, true))
  })
  it('giữ lượt ngắn, mã, bảng, danh sách, tiếng Việt tổ hợp và nguồn đã phân quyền', () => {
    for (const suffix of [
      '\n~~~\ncode\n~~~',
      '\n|A|B|',
      '\n1. Nội dung',
      '\nhttps://example.org',
      '\n`code`',
    ]) {
      const input = turns(question, details.join(' ') + suffix)
      expect(packCompanionContext(input)).toEqual(packCompanionContext(input, true))
    }
    const short = turns(question, details.join(' '), 3)
    expect(packCompanionContext(short)).toEqual(packCompanionContext(short, true))
    expect(packCompanionContext(turns(question.normalize('NFD'))).messages[1]?.content).toContain(
      '[…]',
    )
  })
  it('chỉ gộp khối dữ liệu trùng cùng nguồn, giữ tóm tắt trong thẻ dữ liệu và không đưa nó thành lời nhắn', () => {
    const block = { ...item('Đang học đọc', 'companion'), provenance: 'companion_summary:learning' }
    const input = [
      item('Chào'),
      block,
      { ...block },
      { ...block, provenance: 'personal_memory:manual' },
      { ...block, sourceId: '00000000-0000-4000-8000-000000000002' },
    ]
    expect(packCompanionContext(input).contextBlocks).toHaveLength(3)
    expect(packCompanionContext(input, true).contextBlocks).toHaveLength(4)
    expect(packCompanionContext(input).messages).toEqual([{ role: 'user', content: 'Chào' }])
    expect(packCompanionContext([]).messages).toEqual([{ role: 'user', content: '' }])
  })
})

it('hội thoại nhiều chủ đề chỉ rút phần cũ đủ khớp, giữ câu sửa lỗi và số liệu', () => {
  const exchanges = [
    [
      'Tôi nên đọc đuôi từ ra sao?',
      'Bắt đầu bằng cách chọn một đoạn hội thoại rất ngắn từ nguồn bạn yêu thích. Cất phụ đề trong lần đầu để chú ý tới giọng và nhịp tự nhiên của người đọc. Khi luyện phát âm tiếng Anh, hãy phân biệt âm cuối của từ cap và cab bằng độ rung ở cổ. Bạn có thể nhờ một người bạn chọn ngẫu nhiên một từ rồi thử viết ra từ mình vừa nhận diện. Dành thời gian xem lại bản ghi riêng và đánh dấu bằng màu để nhận ra chỗ còn dễ nhầm. Đính chính: chỉ tập 8 phút mỗi lần. Khi đã quen, hãy thử đổi vai với người cùng học.',
    ],
    [
      'Tôi cần học đại số.',
      'Đầu tiên hãy kiểm tra dạng phương trình đang xét. Hai vế cần được biến đổi tương đương qua từng bước giải. Trình bày mỗi phép biến đổi trên một dòng riêng để dễ xem lại khi đối chiếu kết quả. Đưa các hạng tử chứa ẩn về cùng một phía và hằng số về phía còn lại. Kiểm tra điều kiện xác định để tránh đưa vào nghiệm ngoại lai khi nhân hai vế với cùng một biểu thức. Cuối bài luôn thử lại kết quả vào đề gốc để biết phép biến đổi có hợp lệ hay không. Bạn có thể gửi một bài cụ thể để cùng giải.',
    ],
    [
      'Tôi muốn sửa trọng âm.',
      'Một cách đơn giản là đánh dấu nhịp bằng tay. Trước khi bắt đầu, hãy đặt điện thoại cách miệng một khoảng vừa phải để bản thu rõ ràng hơn. Tập trung luyện phát âm tiếng Anh theo nhịp mạnh nhẹ, chẳng hạn nhấn vào âm đầu của từ happy. Đọc chậm rãi trong một căn phòng yên tĩnh rồi thử tăng dần tốc độ. Tự thu lại đoạn hội thoại ngắn với một người bạn và viết ra những điểm khác biệt giữa hai bản thu để dễ đối chiếu. Không nhấn mạnh mọi từ trong câu. Bạn muốn thử với các từ chỉ cảm xúc chứ?',
    ],
    [
      'Tôi có thể học vào buổi tối.',
      'Buổi tối phù hợp nếu bạn vẫn tập trung. Chọn một giờ cố định sau bữa ăn và đặt lời nhắc nhẹ trên lịch cá nhân. Chuẩn bị sẵn tài liệu để khi đến giờ có thể bắt đầu ngay, tránh mất thời gian tìm kiếm. Chọn một bài vừa sức và xen kẽ giữa phần ôn cũ và phần thực hành. Khi hoàn thành, ghi lại những điểm chưa rõ để hỏi vào hôm sau. Nếu thấy mệt, hãy chuyển sang hoạt động nhẹ như đọc truyện và nghỉ sớm. Việc duy trì thói quen đều đặn quan trọng hơn cố học thật nhiều trong một buổi.',
    ],
    [
      'Tôi thích học bằng phim.',
      'Chọn một cảnh phim quen thuộc có lời thoại rõ và nhịp độ vừa phải. Xem trọn cảnh một lần để hiểu tình huống và cảm xúc của nhân vật. Lần kế tiếp hãy bật phụ đề và ghi lại các cụm từ giao tiếp có thể dùng trong cuộc sống. Thử đóng vai một nhân vật rồi đáp lời với cách ngắt nghỉ tự nhiên. Có thể dùng phần ghi chú trên điện thoại để lưu lại những câu mình yêu thích và đánh dấu câu cần ôn thêm. Hôm sau hãy thử kể lại cảnh phim bằng lời của mình để kiểm tra mức độ ghi nhớ.',
    ],
  ] as const
  const input = [
    item(question),
    ...exchanges.flatMap(([u, a]) => [item(u, 'user'), item(a, 'companion')]),
  ]
  const after = packCompanionContext(input).messages
  expect(after[1]?.content).toContain('cap và cab')
  expect(after[1]?.content).toContain('Đính chính: chỉ tập 8 phút mỗi lần.')
  expect(after[3]?.content).toBe(exchanges[1][1])
  expect(after[5]?.content).toContain('happy')
  expect(after[5]?.content).toContain('Không nhấn mạnh mọi từ trong câu.')
  expect(after.filter((m) => m.content.includes('[…]'))).toHaveLength(2)
})
