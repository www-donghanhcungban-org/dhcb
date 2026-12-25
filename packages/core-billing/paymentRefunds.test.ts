// Unit test hàng chờ hoàn tiền (changelog 0546). Ràng buộc/trigger thật: paymentCancel.integration.test.ts.
import { describe, it, expect, vi } from 'vitest'
import { REFUND_REVIEW_REASONS } from '@dhcb/core-contracts/paymentCancel'
import {
  listRefunds,
  manualMatchTxnId,
  markNotNeeded,
  markRefunded,
  normalizeRefundAmount,
  recordRefundNeeded,
  refundReasonFor,
} from './paymentRefunds.js'

describe('refundReasonFor — đơn nào mà tiền về thì phải hoàn', () => {
  it.each([
    { status: 'pending', user_id: 'u1', want: null },
    { status: 'expired', user_id: 'u1', want: null }, // quá hạn thường: giữ luồng LATE cũ
    { status: 'cancelled', user_id: 'u1', want: 'cancelled_by_user' },
    { status: 'cancelled', user_id: null, want: 'cancelled_by_user' },
    { status: 'expired', user_id: null, want: 'account_deleted' },
    { status: 'pending', user_id: null, want: 'account_deleted' },
  ])('status=$status user=$user_id → $want', ({ status, user_id, want }) => {
    expect(refundReasonFor({ status, user_id, provider_txn_id: null }, 't1')).toBe(want)
  })

  // Đơn ĐÃ TRẢ (0773): phân biệt gửi lặp · khoản chuyển trùng · đơn admin khớp tay. Kết quả không
  // phụ thuộc chủ tài khoản còn hay đã xoá.
  it.each(['u1', null])('đơn paid, user=%s: so mã giao dịch', (user_id) => {
    const reason = (stored: string | null, incoming: string) =>
      refundReasonFor({ status: 'paid', user_id, provider_txn_id: stored }, incoming)
    expect(reason('t1', 't1')).toBeNull()
    expect(reason('t1', 't2')).toBe('duplicate_payment')
    expect(reason(null, 't2')).toBe('manual_match_review')
    expect(reason(manualMatchTxnId('p1'), 't2')).toBe('manual_match_review')
  })
})

describe('normalizeRefundAmount — cột bigint CHECK >= 0 không được làm mất dòng', () => {
  it.each([
    { raw: 99_000, want: 99_000, adjusted: false },
    { raw: 0, want: 0, adjusted: false },
    { raw: 99_000.4, want: 99_000, adjusted: true },
    { raw: 99_000.5, want: 99_001, adjusted: true },
    { raw: -1, want: 0, adjusted: true },
    { raw: 1e30, want: Number.MAX_SAFE_INTEGER, adjusted: true },
    { raw: Number.POSITIVE_INFINITY, want: 0, adjusted: true },
  ])('$raw → $want', ({ raw, want, adjusted }) => {
    expect(normalizeRefundAmount(raw)).toEqual({ amountVnd: want, adjusted })
  })
})

describe('recordRefundNeeded', () => {
  const input = {
    paymentId: 'p1',
    providerTxnId: '92704',
    amountVnd: 99_000,
    reason: 'cancelled_by_user' as const,
    gateway: 'VCB',
    referenceCode: 'R1',
    receivingAccount: '0123',
    transactionDate: '2026-10-09 14:02:37',
  }

  it('dòng mới → created; idempotent nhờ on conflict', async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 1, rows: [{ id: 'r1' }] })
    expect(await recordRefundNeeded({ query } as never, input)).toBe('created')
    const [sql, params] = query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('on conflict (provider, provider_txn_id) do nothing')
    expect(params).toEqual([
      'p1',
      '92704',
      99_000,
      'cancelled_by_user',
      'VCB',
      'R1',
      '0123',
      '2026-10-09 14:02:37',
    ])
  })

  it('SePay gửi lại → already_recorded (không lỗi); lý do cũ không tra thêm gì', async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 0, rows: [] })
    expect(await recordRefundNeeded({ query } as never, input)).toBe('already_recorded')
    expect(query).toHaveBeenCalledTimes(1)
  })

  // 0773: mã giao dịch đã là chứng từ của đơn KHÁC thì không phải khoản thừa của đơn này.
  it.each(['duplicate_payment', ...REFUND_REVIEW_REASONS] as const)(
    '%s không ghi được dòng → phân biệt "đã có dòng" với "chứng từ của đơn khác"',
    async (reason) => {
      for (const [recorded, want] of [
        [true, 'already_recorded'],
        [false, 'other_order_receipt'],
      ] as const) {
        const query = vi
          .fn()
          .mockResolvedValueOnce({ rowCount: 0, rows: [] })
          .mockResolvedValueOnce({ rowCount: 1, rows: [{ recorded }] })
        expect(await recordRefundNeeded({ query } as never, { ...input, reason })).toBe(want)
        const [insertSql] = query.mock.calls[0] as [string]
        // Kiểm và ghi trong CÙNG một câu lệnh.
        expect(insertSql).toMatch(/insert into public\.payment_refunds[\s\S]*not exists/)
        expect(query.mock.calls[1]?.[1]).toEqual(['92704'])
      }
    },
  )

  it('lỗi CSDL → ném', async () => {
    const query = vi.fn().mockRejectedValue(new Error('db down'))
    await expect(recordRefundNeeded({ query } as never, input)).rejects.toThrow('db down')
  })
})

describe('markRefunded', () => {
  it('needed → marked', async () => {
    const query = vi
      .fn()
      .mockResolvedValue({ rowCount: 1, rows: [{ refunded_at: new Date('2026-10-09T08:00:00Z') }] })
    expect(await markRefunded({ query } as never, 'r1', 'a1', 'note')).toEqual({
      kind: 'marked',
      refundedAt: '2026-10-09T08:00:00.000Z',
    })
  })

  it('đã refunded → already_refunded với thời điểm CŨ', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({
        rows: [{ status: 'refunded', refunded_at: new Date('2026-10-01T00:00:00Z') }],
      })
    expect(await markRefunded({ query } as never, 'r1', 'a1', 'note')).toEqual({
      kind: 'already_refunded',
      refundedAt: '2026-10-01T00:00:00.000Z',
    })
  })

  it('không tồn tại → not_found', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({ rows: [] })
    expect(await markRefunded({ query } as never, 'r1', 'a1', 'note')).toEqual({
      kind: 'not_found',
    })
  })

  it('đã đóng "không phải hoàn" → báo đúng trạng thái, không phải not_found', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({
        rows: [{ status: 'not_needed', refunded_at: new Date('2026-10-01T00:00:00Z') }],
      })
    expect(await markRefunded({ query } as never, 'r1', 'a1', 'note')).toEqual({
      kind: 'already_not_needed',
      closedAt: '2026-10-01T00:00:00.000Z',
    })
  })
})

describe('markNotNeeded — đóng khoản đã đối chiếu, không phải hoàn', () => {
  const closedAt = new Date('2026-10-09T08:00:00Z')

  it('needed + lý do cần đối chiếu → marked; điều kiện nằm trong câu UPDATE', async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 1, rows: [{ refunded_at: closedAt }] })
    expect(await markNotNeeded({ query } as never, 'r1', 'a1', 'note')).toEqual({
      kind: 'marked',
      closedAt: closedAt.toISOString(),
    })
    const [sql, params] = query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain("status = 'needed' and reason = any($4::text[])")
    expect(params).toEqual(['r1', 'a1', 'note', [...REFUND_REVIEW_REASONS]])
  })

  it.each([
    [{ status: 'not_needed', refunded_at: closedAt }, 'already_not_needed'],
    [{ status: 'refunded', refunded_at: closedAt }, 'already_refunded'],
    [{ status: 'needed', refunded_at: null }, 'reason_not_allowed'],
    [undefined, 'not_found'],
  ])('không đổi được dòng nào, đọc lại thấy %j → %s', async (row, kind) => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 0, rows: [] })
      .mockResolvedValueOnce({ rows: row ? [row] : [] })
    expect(await markNotNeeded({ query } as never, 'r1', 'a1', 'note')).toMatchObject({ kind })
  })
})

describe('listRefunds — giới hạn số dòng không được che khoản chắc chắn phải hoàn', () => {
  it('xếp: chưa xử lý trước, trong đó khoản cần đối chiếu đứng sau', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] })
    await listRefunds({ query } as never)
    const [sql, params] = query.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain(
      'order by r.status asc, (r.reason = any($2::text[])) asc, r.received_at desc',
    )
    expect(params).toEqual([100, [...REFUND_REVIEW_REASONS]])
  })
})
