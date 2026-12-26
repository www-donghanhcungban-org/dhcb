import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PROGRAMMING_LESSONS } from '@dhcb/subject-programming/lessons'
import { buildSeoPages, clip, isPrivatePath, pageKey, type StorySummary } from './seoContent.js'

const STORIES = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../dhcb/public/data/stories/index.json'), 'utf8'),
) as StorySummary[]
const PAGES = buildSeoPages(STORIES)
const all = [...PAGES.values()]

describe('buildSeoPages', () => {
  it('không trùng khoá, không trang riêng tư, mô tả đủ ngắn', () => {
    expect(new Set(all.map((p) => p.path)).size).toBe(all.length)
    expect(all.filter((p) => isPrivatePath(p.path))).toEqual([])
    expect(all.filter((p) => !p.description || p.description.length > 160)).toEqual([])
  })

  it('mọi liên kết con đều trỏ tới trang có trong sổ', () => {
    const dead = all.flatMap((p) => p.links ?? []).filter((l) => !PAGES.has(pageKey(l.path)))
    expect(dead).toEqual([])
  })

  it('có đủ bài học và truyện', () => {
    expect(all.length).toBeGreaterThan(PROGRAMMING_LESSONS.length + STORIES.length)
  })
})

describe('hàm phụ', () => {
  it('pageKey bỏ mô tả và gạch cuối', () => {
    expect(pageKey('/a/x--mo-ta/y--z/')).toBe('/a/x/y')
    expect(pageKey('/')).toBe('/')
  })

  it('clip cắt ở ranh giới từ', () => {
    expect(clip('  một   hai  ')).toBe('một hai')
    expect(clip('abc def ghi', 8)).toBe('abc…')
    expect(clip('abcdefghij', 5)).toBe('abcd…')
  })

  it('isPrivatePath so theo đoạn đường dẫn', () => {
    expect(isPrivatePath('/ghi-chu/kanban')).toBe(true)
    expect(isPrivatePath('/ghi-chu-cong-khai')).toBe(false)
  })
})
