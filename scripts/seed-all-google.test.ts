// Test phần seed Google Cloud TTS trong MỨC MIỄN PHÍ của scripts/seed-all.ts (--google-only,
// --google-budget). Cờ được đọc lúc nạp module nên mỗi ca nạp lại module với env khác nhau. Không
// đụng DB/mạng.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isValidElevenVoice } from '@dhcb/core-ai/elevenLabsTts'
import { isValidStudioVoice } from '@dhcb/core-ai/googleTts'

// Mỗi ca nạp lại seed-all (đọc cả kho dữ liệu, dựng hàng trăm nghìn tác vụ) — nặng hơn 5s mặc định.
vi.setConfig({ testTimeout: 60_000 })

type Loaded = Awaited<ReturnType<typeof loadSeed>>
async function loadSeed(env: Record<string, string | undefined>) {
  vi.resetModules()
  for (const k of ['SEED_GOOGLE_ONLY', 'SEED_GOOGLE_BUDGET', 'SEED_ELEVEN_ONLY', 'SEED_ELEVEN']) {
    delete process.env[k]
  }
  for (const [k, v] of Object.entries(env)) if (v !== undefined) process.env[k] = v
  return import('./seed-all')
}
afterEach(() => {
  for (const k of ['SEED_GOOGLE_ONLY', 'SEED_GOOGLE_BUDGET', 'SEED_ELEVEN_ONLY', 'SEED_ELEVEN']) {
    delete process.env[k]
  }
})

// stats dựng từ tác vụ thật của repo: mỗi nhóm một CatStat (đủ cho planCategoryTasks).
const statsOf = (seed: Loaded) => {
  const all = seed.loadPatternTasks()
  return seed.CATEGORIES.map((c) => ({
    id: c.id,
    label: c.label,
    total: 0,
    done: 0,
    remaining: all.filter((t) => t.cat === c.id),
  }))
}
const ids = (seed: Loaded) => seed.CATEGORIES.map((c) => c.id)

describe('seed-all — --google-only / --google-budget', () => {
  it('chỉ giữ tác vụ Google Cloud TTS và mỗi loại giọng không vượt trần', async () => {
    const budget = 20_000
    const seed = await loadSeed({ SEED_GOOGLE_ONLY: '1', SEED_GOOGLE_BUDGET: String(budget) })
    const plan = seed.planCategoryTasks(statsOf(seed), ids(seed))
    expect(plan.length).toBeGreaterThan(0)
    expect(plan.every((t) => seed.isGoogleCloudTask(t))).toBe(true)
    const spent = { chirp: 0, studio: 0 }
    for (const t of plan) spent[seed.googlePool(t)] += seed.googleChars(t)
    expect(spent.chirp).toBeLessThanOrEqual(budget)
    expect(spent.studio).toBeLessThanOrEqual(budget)
    // Có trần nhỏ hơn tổng nhu cầu thì thật sự phải cắt (không phải trần vô nghĩa).
    const unlimited = await loadSeed({ SEED_GOOGLE_ONLY: '1', SEED_GOOGLE_BUDGET: '999999999' })
    expect(unlimited.planCategoryTasks(statsOf(unlimited), ids(unlimited)).length).toBeGreaterThan(
      plan.length,
    )
  })

  it('hai loại giọng tính RIÊNG: Studio hết trần không chặn Chirp 3 HD', async () => {
    const seed = await loadSeed({ SEED_GOOGLE_ONLY: '1', SEED_GOOGLE_BUDGET: '5000' })
    const plan = seed.planCategoryTasks(statsOf(seed), ids(seed))
    const pools = new Set(plan.map((t) => seed.googlePool(t)))
    expect(pools).toEqual(new Set(['chirp', 'studio']))
    expect(plan.some((t) => isValidStudioVoice(t.voice))).toBe(true)
  })

  it('thứ tự ưu tiên: nhóm nhỏ trước, giáo trình/Cụm từ sau cùng', async () => {
    const seed = await loadSeed({ SEED_GOOGLE_ONLY: '1', SEED_GOOGLE_BUDGET: '999999999' })
    const cats = seed.planCategoryTasks(statsOf(seed), ids(seed)).map((t) => t.cat)
    const order = [
      'cefr',
      'lessons-early',
      'lessons-rest',
      'pron',
      'challenge',
      'curriculum',
      'patterns',
    ]
    const firstAt = (c: string) => cats.indexOf(c as never)
    const present = order.filter((c) => firstAt(c) !== -1)
    expect(present.length).toBeGreaterThan(2)
    expect(present.map(firstAt)).toEqual([...present.map(firstAt)].sort((a, b) => a - b))
  })

  it('dừng ở tác vụ đầu tiên làm lố, không nhảy cóc sang tác vụ nhỏ hơn', async () => {
    const unlimited = await loadSeed({ SEED_GOOGLE_ONLY: '1', SEED_GOOGLE_BUDGET: '999999999' })
    const all = unlimited
      .planCategoryTasks(statsOf(unlimited), ids(unlimited))
      .filter((t) => unlimited.googlePool(t) === 'chirp')
    const limited = await loadSeed({ SEED_GOOGLE_ONLY: '1', SEED_GOOGLE_BUDGET: '3000' })
    const kept = limited
      .planCategoryTasks(statsOf(limited), ids(limited))
      .filter((t) => limited.googlePool(t) === 'chirp')
    // Phần giữ lại phải là TIỀN TỐ của danh sách không trần (cùng thứ tự).
    const key = (t: (typeof all)[number]) =>
      `${t.cat}|${t.type === 'pron' ? t.word : t.text}|${t.voice}`
    expect(kept.length).toBeGreaterThan(0)
    expect(kept.length).toBeLessThan(all.length)
    expect(kept.map(key)).toEqual(all.slice(0, kept.length).map(key))
  })

  it('không đụng tác vụ ElevenLabs khi chạy chung (chỉ lọc/giới hạn tác vụ Google)', async () => {
    const seed = await loadSeed({ SEED_ELEVEN: '1', SEED_GOOGLE_BUDGET: '3000' })
    const withBudget = seed.planCategoryTasks(statsOf(seed), ids(seed))
    const plain = await loadSeed({ SEED_ELEVEN: '1' })
    const without = plain.planCategoryTasks(statsOf(plain), ids(plain))
    const eleven = (ts: typeof withBudget) => ts.filter((t) => isValidElevenVoice(t.voice)).length
    expect(eleven(withBudget)).toBe(eleven(without))
    expect(withBudget.length).toBeLessThan(without.length)
  })

  it('không đặt cờ thì kế hoạch y hệt trước (không trần, không lọc)', async () => {
    const seed = await loadSeed({})
    const all = statsOf(seed).flatMap((s) => s.remaining)
    expect(seed.planCategoryTasks(statsOf(seed), ids(seed)).length).toBe(all.length)
  })

  describe('cờ sai thì báo lỗi và thoát, không âm thầm chạy không trần', () => {
    const run = async (env: Record<string, string | undefined>) => {
      const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
        throw new Error('exit')
      }) as never)
      const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      try {
        await expect(loadSeed(env)).rejects.toThrow('exit')
        expect(exit).toHaveBeenCalledWith(1)
        return err.mock.calls.flat().join(' ')
      } finally {
        exit.mockRestore()
        err.mockRestore()
      }
    }
    it('--google-only thiếu --google-budget', async () => {
      expect(await run({ SEED_GOOGLE_ONLY: '1' })).toContain('--google-budget')
    })
    it('trần không phải số nguyên dương', async () => {
      for (const bad of ['0', '-5', 'abc', '1.5', '1e6', '']) {
        expect(await run({ SEED_GOOGLE_BUDGET: bad })).toContain('--google-budget')
      }
    })
    it('--google-only cùng --eleven-only', async () => {
      expect(
        await run({
          SEED_GOOGLE_ONLY: '1',
          SEED_GOOGLE_BUDGET: '1000',
          SEED_ELEVEN: '1',
          SEED_ELEVEN_ONLY: '1',
        }),
      ).toContain('--eleven-only')
    })
  })
})
