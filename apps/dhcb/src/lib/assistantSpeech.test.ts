import { expect, it } from 'vitest'
import { assistantSpeech } from './assistantSpeech'
it.each([
  ['** 1. Học từ mới **\n**2.** Đọc lại.', 'Học từ mới. Đọc lại.'],
  ['## **Hôm nay**\n- *Listen*\n+ _Repeat_\n1) __Speak__', 'Hôm nay. Listen. Repeat. Speak'],
  ['> Thử [bài nghe](https://example.org/a_(b))\n---\n* **Xin chào!', 'Thử bài nghe. Xin chào!'],
  ['3.14 và 2 * 5, C# và C++', '3.14 và 2 nhân 5, C# và C++'],
  [
    '| English | Tiếng Việt |\n| --- | :---: |\n| hello | chào |',
    'English, Tiếng Việt. hello, chào',
  ],
  ['** \n---\n***', ''],
  [
    'Gọi 111.\n```ts\nlet n = 123\n```\nNhớ nhé!',
    'Gọi 111. Bạn xem đoạn mã trên màn hình nhé. Nhớ nhé!',
  ],
  ['- [x] `snake_case`\n- [ ] ~~thử~~', 'snake_case. thử'],
])('chuyển lời AI %s', (raw, expected) => expect(assistantSpeech(raw)).toBe(expected))
it('giữ cách đọc tiếng Anh', () => expect(assistantSpeech('**2*3**', 'en-US')).toBe('2 times 3'))
