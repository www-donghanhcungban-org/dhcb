// Ba endpoint AI từng chung khoá `default:<ip>` nên luyện nói (STT rồi agent) bị 429 sớm.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('giới hạn tốc độ của các endpoint AI dùng bộ đếm riêng', () => {
  it.each([
    ['packages/core-ai/ai.ts', "checkRateLimit(clientIp, 5, 'agent')"],
    ['packages/core-ai/stt.ts', "checkRateLimit(clientIp, 15, 'stt')"],
    [
      'apps/server/src/api/subjects/english/pronounce-assess.ts',
      "checkRateLimit(clientIp, 10, 'pronounce')",
    ],
  ])('%s', (file, call) => {
    expect(readFileSync(file, 'utf8')).toContain(call)
  })
})
