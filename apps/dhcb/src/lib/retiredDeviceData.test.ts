// retiredDeviceData.test.ts — Dọn bằng chứng bốn môn đã gỡ khỏi localStorage (S4).
// Bất biến: chỉ bỏ thứ CHẮC CHẮN của bốn môn; bản ghi lạ/hỏng và khoá khác giữ nguyên; chạy lại
// không đổi gì.
import { beforeEach, describe, expect, it } from 'vitest'
import { cleanRetiredEvidenceOnDevice } from './retiredDeviceData'

const row = (subjectId: string) => ({
  input: { subjectId, contentId: 'x-1' },
  evidence: { subjectId, contentId: 'x-1' },
})

beforeEach(() => localStorage.clear())

describe('cleanRetiredEvidenceOnDevice', () => {
  it('xoá khoá khi mọi dòng đều của môn đã gỡ (nhật ký và hàng đợi)', () => {
    localStorage.setItem('dhcb_evidence_u1', JSON.stringify([row('physics'), row('biology')]))
    localStorage.setItem(
      'dhcb_evidence_pending_u1',
      JSON.stringify([{ ...row('chemistry'), reason: 'offline' }]),
    )
    expect(cleanRetiredEvidenceOnDevice(localStorage)).toBe(2)
    expect(localStorage.getItem('dhcb_evidence_u1')).toBeNull()
    expect(localStorage.getItem('dhcb_evidence_pending_u1')).toBeNull()
  })

  it('chỉ bỏ dòng của môn đã gỡ, giữ dòng khác (kể cả dòng không nhận ra)', () => {
    const lạ = { something: 'else' }
    localStorage.setItem(
      'dhcb_evidence_u1',
      JSON.stringify([row('physics'), row('programming'), lạ]),
    )
    expect(cleanRetiredEvidenceOnDevice(localStorage)).toBe(1)
    expect(JSON.parse(localStorage.getItem('dhcb_evidence_u1')!)).toEqual([row('programming'), lạ])
  })

  it('trạng thái dạng map: bỏ khoá `<môn đã gỡ>:<bài>`, giữ khoá khác', () => {
    localStorage.setItem(
      'dhcb_evidence_state_u1',
      JSON.stringify({
        'physics:ly10-c1-b1': { a: 1 },
        'Biology:sinh10-c2-b5': { a: 2 },
        'x:y': { a: 3 },
      }),
    )
    expect(cleanRetiredEvidenceOnDevice(localStorage)).toBe(1)
    expect(JSON.parse(localStorage.getItem('dhcb_evidence_state_u1')!)).toEqual({ 'x:y': { a: 3 } })
  })

  it('bản ghi hỏng hoặc dạng lạ giữ nguyên, không đụng khoá của module khác', () => {
    localStorage.setItem('dhcb_evidence_u1', '{không phải json')
    localStorage.setItem('dhcb_evidence_u2', JSON.stringify('một chuỗi'))
    localStorage.setItem('srs_u1', JSON.stringify({ 'stem:physics:ly10-c1-b1:0': { due: 1 } }))
    localStorage.setItem('dhcb_intent_u1', '{}')
    expect(cleanRetiredEvidenceOnDevice(localStorage)).toBe(0)
    expect(localStorage.getItem('dhcb_evidence_u1')).toBe('{không phải json')
    expect(localStorage.getItem('dhcb_evidence_u2')).toBe(JSON.stringify('một chuỗi'))
    expect(localStorage.getItem('srs_u1')).not.toBeNull() // SRS dùng chung: KHÔNG đụng
    expect(localStorage.getItem('dhcb_intent_u1')).toBe('{}')
  })

  it('chạy lại lần hai không đổi gì', () => {
    localStorage.setItem('dhcb_evidence_u1', JSON.stringify([row('physics'), row('programming')]))
    expect(cleanRetiredEvidenceOnDevice(localStorage)).toBe(1)
    const sau = localStorage.getItem('dhcb_evidence_u1')
    expect(cleanRetiredEvidenceOnDevice(localStorage)).toBe(0)
    expect(localStorage.getItem('dhcb_evidence_u1')).toBe(sau)
  })

  it('storage ném lỗi (bị chặn quyền) thì không ném ra ngoài', () => {
    const hong = {
      length: 1,
      key: () => {
        throw new Error('blocked')
      },
    } as unknown as Storage
    expect(cleanRetiredEvidenceOnDevice(hong)).toBe(0)
  })
})
