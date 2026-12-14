import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  claimStory,
  emptyManifest,
  inferFirstModelPlan,
  loadManifest,
  markRedone,
  modelAt,
  needsRedo,
  ownerOf,
  parseWindows,
  saveManifest,
} from './storyModelManifest.ts'

const W = parseWindows('old<2026-12-01;mid<2026-12-14T14:34:00Z;new')
const d = (iso: string) => new Date(iso)

describe('ownerOf / claimStory', () => {
  it('chưa ai nhận → unclaimed; nhận rồi → mine/other theo model', () => {
    const m = claimStory(emptyManifest(), 's1.json', 'A')
    expect(ownerOf(emptyManifest(), 's1.json', 'A')).toBe('unclaimed')
    expect(ownerOf(m, 's1.json', 'A')).toBe('mine')
    expect(ownerOf(m, 's1.json', 'B')).toBe('other')
  })
  it('không cho nhận lại truyện đã có chủ và không sửa sổ cũ', () => {
    const base = emptyManifest()
    const m = claimStory(base, 's1.json', 'A')
    expect(base.stories).toEqual({})
    expect(() => claimStory(m, 's1.json', 'B')).toThrow(/đã thuộc model A/)
  })
})

describe('redo', () => {
  it('needsRedo/markRedone theo từng câu và từng truyện', () => {
    const m = claimStory(emptyManifest(), 's1.json', 'A', ['h1', 'h2', 'h1'])
    expect(needsRedo(m, 's1.json', 'h1')).toBe(true)
    expect(needsRedo(m, 's2.json', 'h1')).toBe(false)
    const m2 = markRedone(m, 's1.json', 'h1')
    expect(needsRedo(m2, 's1.json', 'h1')).toBe(false)
    expect(needsRedo(m2, 's1.json', 'h2')).toBe(true)
    expect(needsRedo(m, 's1.json', 'h1')).toBe(true) // sổ cũ không bị sửa
  })
})

describe('parseWindows / modelAt', () => {
  it('chọn đúng model theo mốc, mốc biên thuộc model KẾ', () => {
    expect(modelAt(W, d('2026-08-06T00:00:00Z'))).toBe('old')
    expect(modelAt(W, d('2026-12-01T00:00:00Z'))).toBe('mid')
    expect(modelAt(W, d('2026-12-14T14:33:59Z'))).toBe('mid')
    expect(modelAt(W, d('2026-12-14T14:34:00Z'))).toBe('new')
  })
  it('từ chối khai sai', () => {
    expect(() => parseWindows('')).toThrow()
    expect(() => parseWindows('a;b')).toThrow(/mốc ISO/)
    expect(() => parseWindows('a<2026-01-01;b<2026-02-01')).toThrow(/Mục cuối/)
  })
})

describe('inferFirstModelPlan — trộn thì theo model ĐẦU TIÊN', () => {
  it('không có câu nào → null', () => {
    expect(inferFirstModelPlan([], W)).toBeNull()
  })
  it('một model duy nhất → không cần ghi đè', () => {
    const plan = inferFirstModelPlan(
      [
        { hash: 'a', createdAt: d('2026-12-14T12:40:00Z') },
        { hash: 'b', createdAt: d('2026-12-14T13:00:00Z') },
      ],
      W,
    )
    expect(plan).toEqual({ model: 'mid', redo: [] })
  })
  it('trộn → chủ là model của câu CŨ NHẤT, câu của model khác bị ghi đè', () => {
    const plan = inferFirstModelPlan(
      [
        { hash: 'late', createdAt: d('2026-12-14T14:40:00Z') },
        { hash: 'first', createdAt: d('2026-08-06T10:00:00Z') },
        { hash: 'mid', createdAt: d('2026-12-14T13:00:00Z') },
      ],
      W,
    )
    expect(plan).toEqual({ model: 'old', redo: ['mid', 'late'] })
  })
})

describe('loadManifest / saveManifest', () => {
  it('chưa có file → sổ rỗng; ghi rồi đọc lại đúng; file hỏng → ném lỗi', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-manifest-'))
    const file = path.join(dir, 'm.json')
    expect(loadManifest(file)).toEqual(emptyManifest())
    const m = claimStory(emptyManifest(), 's1.json', 'A', ['h'])
    saveManifest(file, m)
    expect(loadManifest(file)).toEqual(m)
    expect(fs.readdirSync(dir)).toEqual(['m.json']) // không để lại file tạm
    fs.writeFileSync(file, '{"version":2}')
    expect(() => loadManifest(file)).toThrow()
    fs.rmSync(dir, { recursive: true })
  })
})
