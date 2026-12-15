// Chỉ dùng cho lời AI. Không sửa văn bản người học, nội dung bài hoặc bản lưu.
export function assistantSpeech(text: string, lang: 'vi-VN' | 'en-US' = 'vi-VN'): string {
  const parts: string[] = []
  let fence = ''
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (fence) {
      if (line.startsWith(fence)) fence = ''
      continue
    }
    const marker = /^(\x60{3,}|~{3,})/.exec(line)
    if (marker) {
      fence = marker[1]!
      parts.push(
        lang === 'vi-VN' ? 'Bạn xem đoạn mã trên màn hình nhé.' : 'See the code on screen.',
      )
      continue
    }
    if (!line || /^[-_*=|:\s]{3,}$/.test(line)) continue
    line = line
      .replace(/^>+\s*/, '')
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-+*•]\s+(?:\[[ xX]\]\s+)?/, '')
      .replace(/!?\[([^\]\n]+)\]\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)/g, '$1')
      // Mở cặp dấu nhấn trước để `2 **3 năm**` và `*x* y = z` không thành phép tính.
      // Hai dấu ** giữa toàn toán hạng (vd 2**3 + 4**5) không phải cặp dấu nhấn.
      .replace(
        /\*\*((?:[^*]|\*(?!\*))+?)\*\*/g,
        (full, content: string, offset: number, source: string) => {
          const before = source[offset - 1] ?? ''
          const after = source.slice(offset + full.length)
          const betweenOperators =
            /\d/.test(before) &&
            /^[+-]?\d/.test(content) &&
            /\d$/.test(content) &&
            /^[+-]?\d/.test(after)
          return content === content.trim() && !betweenOperators ? content : full
        },
      )
      .replace(/(^|[^\p{L}\p{N}_*])\*([^\s*](?:[^*]*[^\s*])?)\*(?![\p{L}\p{N}_*])/gu, '$1$2')
      // Đọc toán tử trước khi bỏ dấu Markdown còn lại, nếu không 2**3 thành 23.
      .replace(/(\d)\s*\*\*(?=\s*[+-]?\d)/g, lang === 'vi-VN' ? '$1 mũ ' : '$1 to the power of ')
      // Chỉ coi dấu sao giữa hai biến đơn là phép nhân khi có dấu bằng theo sau.
      .replace(
        /(^|[^\p{L}\p{N}_])([A-Za-z])\s*\*\s*([A-Za-z])(?=\s*=)/gu,
        lang === 'vi-VN' ? '$1$2 nhân $3' : '$1$2 times $3',
      )
      .replace(/\*{2,}|_{2,}|~{2,}|\x60+/g, '')
      .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?;:)])/g, '$1$2')
      .replace(/(\d)\s*\*(?=\s*\d)/g, lang === 'vi-VN' ? '$1 nhân ' : '$1 times ')
      .replace(/\*/g, '')
      .trim()
      .replace(/^\d{1,3}[.)]\s+/, '')
      .replace(/^[-+•]\s+/, '')
      .replace(/\s+/g, ' ')
    if (line.startsWith('|'))
      line = line
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ')
    if (line) parts.push(line)
  }
  return parts
    .map((s, i) => (i < parts.length - 1 && !/[.!?…:;,]$/.test(s) ? s + '.' : s))
    .join(' ')
}
