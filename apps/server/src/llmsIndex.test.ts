import { describe, it, expect } from 'vitest'
import path from 'node:path'
import { foldText, parseLlmsTxt, readLlmsIndex, searchLlmsEntries } from './llmsIndex.js'

const SAMPLE = `# Tên site

> Tóm tắt.

## Môn Tiếng Anh

- [Luyện nói song ngữ](https://x.org/luyen-noi): nói → AI nghe → trả lời.
- [Từ điển](https://x.org/tu-dien): tra từ Anh – Việt kèm phát âm.

## Môn Lập trình

- [Trang môn Lập trình](https://x.org/lap-trinh)
- không phải liên kết
`

describe('parseLlmsTxt', () => {
  it('lấy tiêu đề, URL, mô tả và mục `##` của từng liên kết', () => {
    const { entries } = parseLlmsTxt(SAMPLE)
    expect(entries).toHaveLength(3)
    expect(entries[0]).toEqual({
      title: 'Luyện nói song ngữ',
      url: 'https://x.org/luyen-noi',
      description: 'nói → AI nghe → trả lời.',
      section: 'Môn Tiếng Anh',
    })
    expect(entries[2]?.section).toBe('Môn Lập trình')
  })

  it('mô tả là tuỳ chọn; dòng không phải liên kết bị bỏ qua', () => {
    const { entries } = parseLlmsTxt(SAMPLE)
    expect(entries[2]?.description).toBe('')
    expect(entries.some((e) => e.title.includes('không phải'))).toBe(false)
  })

  it('giữ nguyên văn Markdown để trả cho Accept: text/markdown', () => {
    expect(parseLlmsTxt(SAMPLE).markdown).toBe(SAMPLE)
  })
})

describe('foldText', () => {
  it('bỏ dấu tiếng Việt, kể cả đ/Đ', () => {
    expect(foldText('Đồng Hành Cùng Bạn')).toBe('dong hanh cung ban')
  })
})

describe('searchLlmsEntries', () => {
  const { entries } = parseLlmsTxt(SAMPLE)

  it('khớp không phân biệt dấu', () => {
    expect(searchLlmsEntries(entries, 'luyen noi')[0]?.title).toBe('Luyện nói song ngữ')
  })

  it('khớp tiêu đề xếp trên khớp mô tả', () => {
    // "từ" có trong mô tả mục 1 ("nói → AI nghe → trả lời" không có) — dùng "tu dien" để so điểm
    const r = searchLlmsEntries(entries, 'tu dien')
    expect(r[0]?.title).toBe('Từ điển')
  })

  it('truy vấn rỗng / toàn ký tự ngắn → không kết quả (không trả cả danh sách)', () => {
    expect(searchLlmsEntries(entries, '')).toEqual([])
    expect(searchLlmsEntries(entries, 'a ?')).toEqual([])
  })

  it('không có gì khớp → mảng rỗng; limit được tôn trọng', () => {
    expect(searchLlmsEntries(entries, 'zzzzzz')).toEqual([])
    expect(searchLlmsEntries(entries, 'mon', 1)).toHaveLength(1)
  })
})

describe('readLlmsIndex', () => {
  it('đọc llms.txt THẬT của repo và có liên kết tuyệt đối tới trang chủ', () => {
    const publicDir = path.join(__dirname, '..', '..', 'dhcb', 'public')
    const index = readLlmsIndex(['/khong/ton/tai', publicDir])
    expect(index).not.toBeNull()
    expect(index!.entries.length).toBeGreaterThan(10)
    expect(index!.entries.every((e) => e.url.startsWith('https://www.donghanhcungban.org/'))).toBe(
      true,
    )
  })

  it('không thư mục nào có file → null (người gọi phải tự xử lý, không bịa)', () => {
    expect(readLlmsIndex(['/khong/ton/tai'])).toBeNull()
  })
})
