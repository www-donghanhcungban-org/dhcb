import { describe, it, expect } from 'vitest'
import {
  LearnerIntentSchema,
  LEARNER_INTENT_SCHEMA_VERSION,
  readStoredLearnerIntent,
} from './learnerIntent.js'

const base = {
  schemaVersion: LEARNER_INTENT_SCHEMA_VERSION,
  subjectIds: ['programming'],
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
}

describe('LearnerIntentSchema', () => {
  it('nhận bản tối thiểu: một môn + hai mốc thời gian', () => {
    const parsed = LearnerIntentSchema.parse(base)
    expect(parsed.subjectIds).toEqual(['programming'])
    expect(parsed.purpose).toBeUndefined()
  })

  it('nhận bản đầy đủ và GIỮ nguyên thứ tự môn người dùng chọn', () => {
    const parsed = LearnerIntentSchema.parse({
      ...base,
      subjectIds: ['programming', 'english'],
      purpose: 'thi_cu',
      timeBudget: 20,
      level: 'lv_some',
    })
    expect(parsed.subjectIds).toEqual(['programming', 'english'])
  })

  it('từ chối subjectIds rỗng', () => {
    expect(LearnerIntentSchema.safeParse({ ...base, subjectIds: [] }).success).toBe(false)
  })

  it('từ chối id môn lạ và id bốn môn đã gỡ', () => {
    for (const id of ['music', 'mathematics', 'physics', 'chemistry', 'biology'])
      expect(LearnerIntentSchema.safeParse({ ...base, subjectIds: [id] }).success, id).toBe(false)
  })

  it('từ chối id môn TRÙNG', () => {
    const r = LearnerIntentSchema.safeParse({ ...base, subjectIds: ['english', 'english'] })
    expect(r.success).toBe(false)
  })

  it('từ chối schemaVersion sai', () => {
    expect(LearnerIntentSchema.safeParse({ ...base, schemaVersion: 2 }).success).toBe(false)
  })

  it('từ chối trường lạ (strict) — kể cả trường chấm điểm và `grade` đã bỏ', () => {
    expect(LearnerIntentSchema.safeParse({ ...base, score: 72 }).success).toBe(false)
    expect(LearnerIntentSchema.safeParse({ ...base, rank: 'A' }).success).toBe(false)
    expect(LearnerIntentSchema.safeParse({ ...base, grade: '10' }).success).toBe(false)
  })

  it('từ chối createdAt không phải số nguyên dương', () => {
    expect(LearnerIntentSchema.safeParse({ ...base, createdAt: 'hôm qua' }).success).toBe(false)
    expect(LearnerIntentSchema.safeParse({ ...base, createdAt: -1 }).success).toBe(false)
    expect(LearnerIntentSchema.safeParse({ ...base, createdAt: 1.5 }).success).toBe(false)
  })

  it('từ chối timeBudget ngoài 5/10/20/30 và level/purpose lạ', () => {
    expect(LearnerIntentSchema.safeParse({ ...base, timeBudget: 15 }).success).toBe(false)
    expect(LearnerIntentSchema.safeParse({ ...base, level: 'gioi' }).success).toBe(false)
    expect(LearnerIntentSchema.safeParse({ ...base, purpose: 'vui' }).success).toBe(false)
  })

  it('từ chối quá số môn đang mở', () => {
    const r = LearnerIntentSchema.safeParse({
      ...base,
      subjectIds: ['english', 'programming', 'x'],
    })
    expect(r.success).toBe(false)
  })
})

describe('readStoredLearnerIntent — đọc ý định lưu từ trước khi gỡ bốn môn', () => {
  it('ý định hiện hành đọc nguyên vẹn', () => {
    expect(readStoredLearnerIntent(base)).toEqual(base)
  })

  it('bỏ môn đã gỡ và `grade`, giữ thứ tự và các trường còn lại', () => {
    const cu = {
      ...base,
      subjectIds: ['physics', 'programming', 'mathematics', 'english'],
      purpose: 'thi_cu',
      timeBudget: 20,
      grade: '11',
    }
    expect(readStoredLearnerIntent(cu)).toEqual({
      ...base,
      subjectIds: ['programming', 'english'],
      purpose: 'thi_cu',
      timeBudget: 20,
    })
  })

  it('chỉ có môn đã gỡ ⇒ null để người học chọn lại, không đoán môn thay họ', () => {
    expect(
      readStoredLearnerIntent({ ...base, subjectIds: ['mathematics'], grade: '10' }),
    ).toBeNull()
  })

  it('môn trùng sau khi lọc chỉ giữ một lần', () => {
    const r = readStoredLearnerIntent({ ...base, subjectIds: ['english', 'biology', 'english'] })
    expect(r?.subjectIds).toEqual(['english'])
  })

  it('dữ liệu hỏng hoặc sai kiểu ⇒ null, không ném', () => {
    for (const hong of [null, undefined, 'x', 42, [], {}, { subjectIds: 'english' }])
      expect(readStoredLearnerIntent(hong), JSON.stringify(hong)).toBeNull()
    expect(readStoredLearnerIntent({ ...base, createdAt: 'hôm qua' })).toBeNull()
  })

  it('trường lạ như `score` vẫn bị từ chối, không được lọc ngầm', () => {
    expect(readStoredLearnerIntent({ ...base, score: 72 })).toBeNull()
  })
})
