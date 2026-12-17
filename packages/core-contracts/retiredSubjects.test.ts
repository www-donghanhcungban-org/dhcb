import { describe, expect, it } from 'vitest'
import {
  isRetiredSubjectId,
  isRetiredSubjectSrsKey,
  withoutRetiredSubjectCards,
} from './retiredSubjects'

describe('retiredSubjects', () => {
  it('nhận đúng bốn môn đã gỡ, không nhận hai môn còn mở', () => {
    for (const id of ['mathematics', 'physics', 'chemistry', 'biology'])
      expect(isRetiredSubjectId(id)).toBe(true)
    for (const id of ['english', 'programming', 'Mathematics', '', undefined])
      expect(isRetiredSubjectId(id)).toBe(false)
  })

  it('khoá thẻ của môn đã gỡ khớp không phân biệt hoa thường', () => {
    expect(isRetiredSubjectSrsKey('stem:physics:ly10-c2-b10:0')).toBe(true)
    expect(isRetiredSubjectSrsKey('STEM:Chemistry:hoa10-b1:3')).toBe(true)
  })

  it('KHÔNG coi khoá lạ hoặc khoá môn còn mở là của môn đã gỡ', () => {
    expect(isRetiredSubjectSrsKey('stem:unknown:bai:0')).toBe(false)
    expect(isRetiredSubjectSrsKey('stem:physics')).toBe(false)
    expect(isRetiredSubjectSrsKey('prog:p1-b1:0')).toBe(false)
    expect(isRetiredSubjectSrsKey('grammar:a1-be')).toBe(false)
    expect(isRetiredSubjectSrsKey('apple')).toBe(false)
  })

  it('withoutRetiredSubjectCards chỉ bỏ thẻ đã gỡ, giữ khoá lạ và giá trị nguyên vẹn', () => {
    const kho = {
      apple: { due: 1 },
      'prog:p1-b1:0': { due: 2 },
      'stem:biology:sinh12-b1:0': { due: 3 },
      'stem:unknown:x:0': { due: 4 },
    }
    expect(withoutRetiredSubjectCards(kho)).toEqual({
      apple: { due: 1 },
      'prog:p1-b1:0': { due: 2 },
      'stem:unknown:x:0': { due: 4 },
    })
  })
})
