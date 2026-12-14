// Test phần seed giọng ElevenLabs của scripts/seed-all.ts (cờ --eleven / SEED_ELEVEN=1). Cờ được
// đọc lúc nạp module nên mỗi ca nạp lại module với env khác nhau. Không đụng DB/mạng.
import { afterEach, describe, expect, it, vi } from 'vitest'

// Mỗi ca nạp lại seed-all (đọc cả kho dữ liệu, dựng ~hàng trăm nghìn tác vụ) — nặng hơn 5s mặc định
// khi CI chạy song song nhiều file.
vi.setConfig({ testTimeout: 60_000 })
import {
  ELEVEN_TONE_TAGS,
  ELEVEN_VOICE_IDS,
  elevenBilledChars,
  elevenVoiceGender,
  isValidElevenVoice,
} from '@dhcb/core-ai/elevenLabsTts'

async function loadSeed(
  eleven: boolean,
  budget?: number,
  lang?: string,
  cat?: string,
  only?: boolean,
) {
  vi.resetModules()
  if (only) process.env.SEED_ELEVEN_ONLY = '1'
  else delete process.env.SEED_ELEVEN_ONLY
  if (cat === undefined) delete process.env.SEED_ELEVEN_CAT
  else process.env.SEED_ELEVEN_CAT = cat
  if (lang === undefined) delete process.env.SEED_ELEVEN_LANG
  else process.env.SEED_ELEVEN_LANG = lang
  if (eleven) process.env.SEED_ELEVEN = '1'
  else delete process.env.SEED_ELEVEN
  if (budget === undefined) delete process.env.ELEVEN_BUDGET_CHARS
  else process.env.ELEVEN_BUDGET_CHARS = String(budget)
  return import('./seed-all')
}

afterEach(() => {
  delete process.env.SEED_ELEVEN_ONLY
  delete process.env.SEED_ELEVEN_CAT
  delete process.env.SEED_ELEVEN_LANG
  delete process.env.SEED_ELEVEN
  delete process.env.ELEVEN_BUDGET_CHARS
})

describe('seed-all — không có --eleven (mặc định)', () => {
  it('KHÔNG sinh tác vụ ElevenLabs nào (không tự tốn tiền)', async () => {
    const { loadPatternTasks } = await loadSeed(false)
    expect(loadPatternTasks().some((t) => isValidElevenVoice(t.voice))).toBe(false)
  })
})

describe('seed-all — có --eleven', () => {
  it('thêm đủ 6 giọng, vào các nhóm câu; KHÔNG vào truyện (Gemini)', async () => {
    const { loadPatternTasks } = await loadSeed(true)
    const eleven = loadPatternTasks().filter((t) => isValidElevenVoice(t.voice))
    expect(new Set(eleven.map((t) => t.voice))).toEqual(new Set(ELEVEN_VOICE_IDS))
    const cats = new Set(eleven.map((t) => t.cat))
    for (const c of [
      'curriculum',
      'cefr',
      'lessons-early',
      'lessons-rest',
      'patterns',
      'challenge',
    ])
      expect(cats.has(c as never)).toBe(true)
    expect(cats.has('stories')).toBe(false)
  })

  it('không trùng (text, giọng) — audio ElevenLabs không phụ thuộc lang', async () => {
    const { loadPatternTasks } = await loadSeed(true)
    const keys = loadPatternTasks()
      .filter((t) => isValidElevenVoice(t.voice))
      .map((t) => `${t.text}|${t.voice}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('giữ nguyên tác vụ Google và đặt ElevenLabs SAU CÙNG', async () => {
    const off = (await loadSeed(false)).loadPatternTasks()
    const { loadPatternTasks } = await loadSeed(true)
    const on = loadPatternTasks()
    const nonEleven = on.filter((t) => !isValidElevenVoice(t.voice))
    // So từng phần tử bằng khoá chuỗi (nhanh hơn toEqual sâu trên ~hàng trăm nghìn đối tượng).
    const key = (t: (typeof on)[number]) =>
      t.type === 'pattern' ? `${t.cat}|${t.text}|${t.voice}` : ''
    expect(nonEleven.length).toBe(off.length)
    expect(nonEleven.every((t, i) => key(t) === key(off[i]!))).toBe(true)
    const firstEleven = on.findIndex((t) => isValidElevenVoice(t.voice))
    expect(on.slice(firstEleven).every((t) => isValidElevenVoice(t.voice))).toBe(true)
  })

  it('hội thoại: mỗi lượt đọc bằng giọng ElevenLabs của đúng giới tính nhân vật (có cả nữ lẫn nam)', async () => {
    const { loadPatternTasks } = await loadSeed(true)
    const lesson = loadPatternTasks().filter(
      (t) => (t.cat === 'lessons-early' || t.cat === 'lessons-rest') && isValidElevenVoice(t.voice),
    )
    const genders = new Set(lesson.map((t) => elevenVoiceGender(t.voice as never)))
    expect(genders).toEqual(new Set(['female', 'male']))
  })
})

describe('hashText — khớp quy ước khoá cache của /api/tts', () => {
  it('giọng ElevenLabs bỏ lang khỏi hash; giọng Google thì giữ', async () => {
    const { hashText } = await loadSeed(false)
    expect(hashText('Hello', 'en-US', 'Alice')).toBe(hashText('Hello', 'vi-VN', 'Alice'))
    expect(hashText('Hello', 'en-US', 'Kore')).not.toBe(hashText('Hello', 'vi-VN', 'Kore'))
    expect(hashText('Hello', 'en-US', 'Alice')).not.toBe(hashText('Hello', 'en-US', 'Eric'))
  })
})

describe('applyElevenBudget — trần ký tự mỗi lượt', () => {
  const BUDGET = 60_000

  it('không đặt trần → giữ nguyên toàn bộ', async () => {
    const { loadPatternTasks, applyElevenBudget } = await loadSeed(true)
    const all = loadPatternTasks()
    expect(applyElevenBudget(all)).toBe(all)
  })

  it('có trần → tổng ký tự ElevenLabs không vượt trần, tác vụ Google giữ nguyên', async () => {
    const { loadPatternTasks, applyElevenBudget } = await loadSeed(true, BUDGET)
    const all = loadPatternTasks()
    const out = applyElevenBudget(all)
    const chars = out
      .filter((t) => isValidElevenVoice(t.voice))
      .reduce((n, t) => n + (t.type === 'pattern' ? t.text.length : 0), 0)
    expect(chars).toBeGreaterThan(0)
    expect(chars).toBeLessThanOrEqual(BUDGET)
    expect(out.filter((t) => !isValidElevenVoice(t.voice))).toEqual(
      all.filter((t) => !isValidElevenVoice(t.voice)),
    )
  })

  it('ưu tiên nhóm nhỏ trước: thứ tự nhóm không bao giờ đi lùi, giáo trình/Cụm từ sau cùng', async () => {
    const order = ['cefr', 'challenge', 'lessons-early', 'lessons-rest', 'curriculum', 'patterns']
    const { loadPatternTasks, applyElevenBudget } = await loadSeed(true, 400_000)
    const ranks = applyElevenBudget(loadPatternTasks())
      .filter((t) => isValidElevenVoice(t.voice))
      .map((t) => order.indexOf(t.type === 'pattern' ? t.cat : ''))
    expect(ranks.length).toBeGreaterThan(0)
    expect(ranks.every((r) => r >= 0)).toBe(true)
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    // Trần 400k chưa đủ cho 2 nhóm khổng lồ (6,4M + 7,7M ký tự) nên chúng không được lọt vào.
    expect(ranks.includes(order.indexOf('patterns'))).toBe(false)
    expect(ranks[0]).toBe(0)
  })
})

describe('giọng điệu theo nhóm câu', () => {
  it('mọi nhóm có tác vụ ElevenLabs đều có giọng điệu khai báo; từ điển/truyện thì không', async () => {
    const { loadPatternTasks, ELEVEN_TONE_BY_CAT } = await loadSeed(true)
    const cats = new Set(
      loadPatternTasks()
        .filter((t) => isValidElevenVoice(t.voice))
        .map((t) => (t.type === 'pattern' ? t.cat : '')),
    )
    for (const c of cats) expect(ELEVEN_TONE_BY_CAT[c as never]).toBeDefined()
    expect(ELEVEN_TONE_BY_CAT).not.toHaveProperty('pron')
    expect(ELEVEN_TONE_BY_CAT).not.toHaveProperty('stories')
    for (const tone of Object.values(ELEVEN_TONE_BY_CAT))
      expect(tone! in ELEVEN_TONE_TAGS).toBe(true)
  })

  it('trần ngân sách tính CẢ thẻ giọng điệu (tổng tính phí không vượt trần)', async () => {
    const budget = 200_000
    const { loadPatternTasks, applyElevenBudget, ELEVEN_TONE_BY_CAT } = await loadSeed(true, budget)
    const billed = applyElevenBudget(loadPatternTasks())
      .filter((t) => isValidElevenVoice(t.voice))
      .reduce(
        (n, t) =>
          t.type === 'pattern' ? n + elevenBilledChars(t.text, ELEVEN_TONE_BY_CAT[t.cat]) : n,
        0,
      )
    expect(billed).toBeGreaterThan(0)
    expect(billed).toBeLessThanOrEqual(budget)
  })
})

describe('seed-all — --eleven-lang (tiếng Anh trước, rồi tiếng Việt)', () => {
  const elevenOf = (tasks: ReturnType<Awaited<ReturnType<typeof loadSeed>>['loadPatternTasks']>) =>
    tasks.filter((t) => isValidElevenVoice(t.voice))

  it('en-US chỉ giữ câu tiếng Anh; vi-VN chỉ giữ câu tiếng Việt; hợp của hai phần đủ toàn bộ', async () => {
    const all = elevenOf((await loadSeed(true)).loadPatternTasks())
    const en = elevenOf((await loadSeed(true, undefined, 'en-US')).loadPatternTasks())
    const vi = elevenOf((await loadSeed(true, undefined, 'vi-VN')).loadPatternTasks())
    expect(en.length).toBeGreaterThan(0)
    expect(vi.length).toBeGreaterThan(0)
    expect(en.every((t) => t.lang === 'en-US')).toBe(true)
    expect(vi.every((t) => t.lang === 'vi-VN')).toBe(true)
    const key = (t: (typeof all)[number]) => `${t.text}|${t.voice}`
    const enKeys = new Set(en.map(key))
    const viKeys = new Set(vi.map(key))
    // Audio ElevenLabs không phụ thuộc lang (hash bỏ lang): cùng một chuỗi chữ có thể nằm ở cả danh
    // sách Anh lẫn Việt. Trong một lượt chạy toàn phần nó chỉ được tính một lần (lang đầu tiên thắng),
    // còn khi chạy lần lượt thì lần sau tự bỏ qua vì audio đã có trong DB — nên giao nhau là vô hại.
    expect(new Set([...enKeys, ...viKeys])).toEqual(new Set(all.map(key)))
  })

  it('bộ lọc không đụng tác vụ Google (chỉ lọc phần ElevenLabs)', async () => {
    const off = (await loadSeed(false)).loadPatternTasks()
    const en = (await loadSeed(true, undefined, 'en-US')).loadPatternTasks()
    expect(en.filter((t) => !isValidElevenVoice(t.voice)).length).toBe(off.length)
  })

  it('không có --eleven thì cờ ngôn ngữ vô tác dụng (không tự sinh tác vụ tính tiền)', async () => {
    const tasks = (await loadSeed(false, undefined, 'en-US')).loadPatternTasks()
    expect(tasks.some((t) => isValidElevenVoice(t.voice))).toBe(false)
  })
})

describe('seed-all — --eleven-cat (làm trọn nhóm nhỏ trước)', () => {
  type Loaded = Awaited<ReturnType<typeof loadSeed>>
  const elevenOf = (tasks: ReturnType<Loaded['loadPatternTasks']>) =>
    tasks.filter((t) => isValidElevenVoice(t.voice))

  it('chỉ giữ các nhóm được liệt kê, không đụng tác vụ Google', async () => {
    const off = (await loadSeed(false)).loadPatternTasks()
    const seed = await loadSeed(true, undefined, undefined, 'challenge,cefr')
    const tasks = seed.loadPatternTasks()
    const cats = new Set(elevenOf(tasks).map((t) => t.cat))
    expect(cats).toEqual(new Set(['challenge', 'cefr']))
    expect(tasks.filter((t) => !isValidElevenVoice(t.voice)).length).toBe(off.length)
  })

  it('thứ tự theo danh sách (challenge trước cefr) và trần cắt ở nhóm sau, không phải nhóm đầu mặc định', async () => {
    const full = await loadSeed(true, undefined, 'en-US', 'challenge,cefr')
    const challengeChars = elevenOf(full.loadPatternTasks())
      .filter((t) => t.cat === 'challenge')
      .reduce((n, t) => n + elevenBilledChars(t.text, full.ELEVEN_TONE_BY_CAT.challenge), 0)
    expect(challengeChars).toBeGreaterThan(0)
    // Trần = đúng cả nhóm challenge + một chút: challenge phải được làm TRỌN rồi mới tới cefr.
    const seed = await loadSeed(true, challengeChars + 500, 'en-US', 'challenge,cefr')
    const kept = elevenOf(seed.applyElevenBudget(seed.loadPatternTasks()) as never)
    const cats = kept.map((t) => t.cat)
    expect(cats.slice(0, cats.lastIndexOf('challenge') + 1).every((c) => c === 'challenge')).toBe(
      true,
    )
    expect(kept.filter((t) => t.cat === 'challenge').length).toBe(
      elevenOf(full.loadPatternTasks()).filter((t) => t.cat === 'challenge').length,
    )
    // Không có cờ: thứ tự mặc định đặt cefr TRƯỚC challenge (nên trần nhỏ sẽ dồn vào cefr).
    const dflt = await loadSeed(true, challengeChars + 500, 'en-US')
    const dkept = elevenOf(dflt.applyElevenBudget(dflt.loadPatternTasks()) as never)
    expect(dkept.every((t) => t.cat === 'cefr')).toBe(true)
  })

  it('không có --eleven thì cờ nhóm vô tác dụng', async () => {
    const tasks = (await loadSeed(false, undefined, undefined, 'challenge')).loadPatternTasks()
    expect(tasks.some((t) => isValidElevenVoice(t.voice))).toBe(false)
  })
})

describe('seed-all — --eleven-only (không kéo theo tác vụ Google/Gemini)', () => {
  type Loaded = Awaited<ReturnType<typeof loadSeed>>
  const statsOf = (seed: Loaded) => {
    const all = seed.loadPatternTasks()
    return (['challenge', 'cefr', 'curriculum', 'patterns'] as const).map((id) => ({
      id,
      label: id,
      total: 0,
      done: 0,
      remaining: all.filter((t) => t.cat === id),
    }))
  }
  const picked = ['challenge', 'cefr', 'curriculum', 'patterns'] as const

  it('có --eleven-only: kế hoạch chỉ gồm tác vụ ElevenLabs của nhóm đã chọn, không có tác vụ Google', async () => {
    const seed = await loadSeed(true, undefined, 'en-US', 'challenge,cefr', true)
    const plan = seed.planCategoryTasks(statsOf(seed), [...picked]) as ReturnType<
      Loaded['loadPatternTasks']
    >
    expect(plan.length).toBeGreaterThan(0)
    expect(plan.every((t) => isValidElevenVoice(t.voice))).toBe(true)
    expect(new Set(plan.map((t) => t.cat))).toEqual(new Set(['challenge', 'cefr']))
  })

  it('không có --eleven-only: cùng cấu hình vẫn kéo theo tác vụ Google (chứng minh cờ có tác dụng)', async () => {
    const seed = await loadSeed(true, undefined, 'en-US', 'challenge,cefr', false)
    const plan = seed.planCategoryTasks(statsOf(seed), [...picked]) as ReturnType<
      Loaded['loadPatternTasks']
    >
    expect(plan.some((t) => !isValidElevenVoice(t.voice))).toBe(true)
  })

  it('trần ngân sách vẫn áp dụng cùng --eleven-only', async () => {
    const seed = await loadSeed(true, 3000, 'en-US', 'challenge,cefr', true)
    const plan = seed.planCategoryTasks(statsOf(seed), [...picked]) as ReturnType<
      Loaded['loadPatternTasks']
    >
    const spent = plan.reduce(
      (n, t) => n + elevenBilledChars(t.text, seed.ELEVEN_TONE_BY_CAT[t.cat]),
      0,
    )
    expect(plan.length).toBeGreaterThan(0)
    expect(spent).toBeLessThanOrEqual(3000)
  })

  describe('giá trị cờ sai thì báo lỗi và thoát, không âm thầm chạy rộng hơn', () => {
    const run = async (eleven: boolean, lang?: string, cat?: string, only?: boolean) => {
      const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
        throw new Error('exit')
      }) as never)
      const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      try {
        await expect(loadSeed(eleven, undefined, lang, cat, only)).rejects.toThrow('exit')
        expect(exit).toHaveBeenCalledWith(1)
        return err.mock.calls.flat().join(' ')
      } finally {
        exit.mockRestore()
        err.mockRestore()
      }
    }
    it('--eleven-lang lạ', async () => {
      expect(await run(true, 'fr-FR')).toContain('--eleven-lang')
    })
    it('--eleven-cat lạ hoặc trùng', async () => {
      expect(await run(true, undefined, 'challenge,khong-co')).toContain('--eleven-cat')
      expect(await run(true, undefined, 'challenge,challenge')).toContain('--eleven-cat')
    })
    it('--eleven-only mà thiếu --eleven', async () => {
      expect(await run(false, undefined, undefined, true)).toContain('--eleven-only')
    })
  })
})
