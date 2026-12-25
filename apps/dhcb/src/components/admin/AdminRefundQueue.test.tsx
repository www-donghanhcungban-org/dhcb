// AdminRefundQueue — hàng chờ hoàn tiền thủ công ở /admin (changelog 0546).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { AdminRefundRow } from '@dhcb/core-contracts/paymentCancel'

vi.mock('@core/authHeader', () => ({ getAuthHeader: () => ({ Authorization: 'Bearer t' }) }))

import AdminRefundQueue from './AdminRefundQueue'

const NEEDED: AdminRefundRow = {
  id: '22222222-2222-4222-8222-222222222222',
  paymentId: 'p1',
  paymentCode: 'DHCB7K2M9QRT',
  provider: 'sepay',
  providerTxnId: '92704',
  amountVnd: 99_000,
  reason: 'cancelled_by_user',
  gateway: 'Vietcombank',
  referenceCode: 'MBVCB.3278907687',
  receivingAccount: '0123499999',
  transactionDate: '2026-10-09 14:02:37',
  receivedAt: '2026-10-09T07:02:40.000Z',
  status: 'needed',
  refundedAt: null,
  refundedBy: null,
  refundNote: null,
  orderAmountVnd: 99_000,
  orderStatus: 'cancelled',
}
const DONE: AdminRefundRow = {
  ...NEEDED,
  id: '33333333-3333-4333-8333-333333333333',
  reason: 'account_deleted',
  status: 'refunded',
  refundedAt: '2026-10-09T08:00:00.000Z',
  refundedBy: 'a1',
  refundNote: 'Đã CK hoàn FT1',
}

let container: HTMLDivElement
let root: Root
const fetchMock = vi.fn()

function respond(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }))
}

async function render(refreshKey = 0) {
  await act(async () => root.render(<AdminRefundQueue refreshKey={refreshKey} />))
  await act(async () => {})
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('AdminRefundQueue', () => {
  it('chưa từng có khoản nào ⇒ không chiếm chỗ', async () => {
    fetchMock.mockReturnValueOnce(respond({ refunds: [] }))
    await render()
    expect(container.innerHTML).toBe('')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/admin-payments?view=refunds')
  })

  it('hiện nổi bật số khoản CẦN hoàn + đủ thông tin SePay; khoản đã hoàn gom riêng', async () => {
    fetchMock.mockReturnValueOnce(respond({ refunds: [NEEDED, DONE] }))
    await render()
    const text = container.textContent ?? ''
    expect(container.querySelector('h4')?.textContent).toBe('Cần hoàn tiền (1)')
    for (const s of ['99.000 đ', '92704', 'MBVCB.3278907687', 'Vietcombank', '0123499999']) {
      expect(text).toContain(s)
    }
    expect(text).toContain('Người dùng đã tự huỷ đơn')
    expect(container.querySelector('details summary')?.textContent).toBe('Đã hoàn (1)')
    expect(text).toContain('Đã CK hoàn FT1')
  })

  it('khoản chuyển trùng nằm ở "Cần hoàn tiền"; đơn khớp tay nằm riêng ở "Cần đối chiếu", không khẳng định phải hoàn', async () => {
    fetchMock.mockReturnValueOnce(
      respond({
        refunds: [
          { ...NEEDED, reason: 'duplicate_payment', providerTxnId: 'TRUNG-1' },
          { ...NEEDED, id: DONE.id, reason: 'manual_match_review', providerTxnId: 'TAY-1' },
        ],
      }),
    )
    await render()
    expect(container.querySelector('h4')?.textContent).toBe('Cần hoàn tiền (1)')
    const review = container.querySelector('[data-refund-review]')!
    expect(review.querySelector('h5')?.textContent).toBe('Cần đối chiếu (1)')
    expect(review.textContent).toContain('TAY-1')
    expect(review.textContent).toContain('chưa rõ')
    expect(review.textContent).not.toContain('TRUNG-1')
    expect(container.textContent).toContain('Khách chuyển trùng')
  })

  it('chỉ có khoản cần đối chiếu ⇒ vẫn hiện nổi bật, số cần hoàn là 0', async () => {
    fetchMock.mockReturnValueOnce(
      respond({ refunds: [{ ...NEEDED, reason: 'manual_match_review' }] }),
    )
    await render()
    expect(container.querySelector('h4')?.textContent).toBe('Cần hoàn tiền (0)')
    expect(container.querySelector('section')?.className).toContain('border-warm-500')
    expect(container.querySelector('h5')?.textContent).toBe('Cần đối chiếu (1)')
  })

  it('"Đã hoàn tiền" khoá tới khi có ghi chú; gửi đúng body rồi tải lại danh sách', async () => {
    fetchMock
      .mockReturnValueOnce(respond({ refunds: [NEEDED] }))
      .mockReturnValueOnce(respond({ ok: true, alreadyRefunded: false }))
      .mockReturnValueOnce(respond({ refunds: [{ ...NEEDED, ...DONE, id: NEEDED.id }] }))
    await render()
    const btn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Đã hoàn tiền',
    )!
    expect(btn.disabled).toBe(true)
    const input = container.querySelector<HTMLInputElement>('input')!
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        ' FT999 ',
      )
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(btn.disabled).toBe(false)
    await act(async () => btn.click())
    await act(async () => {})
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(url).toBe('/api/admin-payments')
    expect(JSON.parse(String(init.body))).toEqual({
      action: 'mark-refunded',
      refundId: NEEDED.id,
      note: 'FT999',
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(container.querySelector('h4')?.textContent).toBe('Cần hoàn tiền (0)')
  })

  describe('nhóm "Cần đối chiếu": đóng khoản', () => {
    const REVIEW: AdminRefundRow = { ...NEEDED, reason: 'manual_match_review' }
    const button = (name: string) =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === name)
    const typeNote = (value: string) => {
      const input = container.querySelector<HTMLInputElement>('[data-refund-review] input')!
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          value,
        )
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }

    it.each([
      { open: 'Không phải hoàn', confirm: 'Xác nhận không phải hoàn', action: 'mark-not-needed' },
      { open: 'Đã hoàn tiền', confirm: 'Xác nhận đã hoàn tiền', action: 'mark-refunded' },
    ])(
      '"$open": khoá tới khi có ghi chú, phải xác nhận rồi mới gửi',
      async ({ open, confirm, action }) => {
        fetchMock
          .mockReturnValueOnce(respond({ refunds: [REVIEW] }))
          .mockReturnValueOnce(respond({ ok: true }))
          .mockReturnValueOnce(
            respond({ refunds: [{ ...REVIEW, ...DONE, reason: REVIEW.reason, id: REVIEW.id }] }),
          )
        await render()
        expect(button(open)!.disabled).toBe(true)
        typeNote(' Khớp sao kê ')
        await act(async () => button(open)!.click())
        expect(fetchMock).toHaveBeenCalledTimes(1) // chưa gửi gì trước khi xác nhận
        expect(container.querySelector('[role="group"]')?.textContent).toContain(
          'không mở lại được',
        )
        expect(document.activeElement).toBe(button(confirm))
        await act(async () => button(confirm)!.click())
        await act(async () => {})
        const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]
        expect(url).toBe('/api/admin-payments')
        expect(init.method).toBe('POST')
        expect(JSON.parse(String(init.body))).toEqual({
          action,
          refundId: REVIEW.id,
          note: 'Khớp sao kê',
        })
        expect(fetchMock).toHaveBeenCalledTimes(3)
        // Dòng vừa đóng biến mất ⇒ trả tiêu điểm về tiêu đề mục, không để rơi về đầu trang.
        expect(document.activeElement).toBe(container.querySelector('h4'))
      },
    )

    it('"Quay lại" không gửi gì, giữ ghi chú, trả tiêu điểm về nút vừa bấm', async () => {
      fetchMock.mockReturnValueOnce(respond({ refunds: [REVIEW] }))
      await render()
      typeNote('abc')
      await act(async () => button('Không phải hoàn')!.click())
      await act(async () => button('Quay lại')!.click())
      expect(container.querySelector('[role="group"]')).toBeNull()
      expect(container.querySelector('input')?.value).toBe('abc')
      expect(document.activeElement).toBe(button('Không phải hoàn'))
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('Enter trong ô ghi chú KHÔNG tự đóng khoản (chưa chọn cách đóng)', async () => {
      fetchMock.mockReturnValueOnce(respond({ refunds: [REVIEW] }))
      await render()
      typeNote('abc')
      const form = container.querySelector('form')!
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('server từ chối (admin khác vừa đóng) → báo lỗi tại dòng, không mất ghi chú', async () => {
      fetchMock
        .mockReturnValueOnce(respond({ refunds: [REVIEW] }))
        .mockReturnValueOnce(respond({ error: 'Khoản này đã được đánh dấu hoàn tiền' }, 409))
      await render()
      typeNote('abc')
      await act(async () => button('Không phải hoàn')!.click())
      await act(async () => button('Xác nhận không phải hoàn')!.click())
      await act(async () => {})
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        'đã được đánh dấu hoàn tiền',
      )
      expect(container.querySelector('input')?.value).toBe('abc')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('khoản chắc chắn phải hoàn KHÔNG có nút "Không phải hoàn"', async () => {
      fetchMock.mockReturnValueOnce(respond({ refunds: [NEEDED] }))
      await render()
      expect(button('Không phải hoàn')).toBeUndefined()
      expect(button('Đã hoàn tiền')).toBeDefined()
    })

    it('khoản đã đóng gom riêng, không gọi là "đã hoàn"; mục hết nổi bật; không còn lời khuyên để nguyên', async () => {
      const closed: AdminRefundRow = {
        ...DONE,
        reason: 'manual_match_review',
        status: 'not_needed',
        refundNote: 'Khớp sao kê ngày 9',
      }
      fetchMock.mockReturnValueOnce(respond({ refunds: [{ ...REVIEW }, closed] }))
      await render()
      expect(container.textContent).not.toContain('để nguyên')
      fetchMock.mockReturnValueOnce(respond({ refunds: [closed] }))
      act(() => root.unmount())
      root = createRoot(container)
      await render()
      expect(container.querySelector('section')?.className).not.toContain('border-warm-500')
      expect(container.querySelector('summary')?.textContent).toBe(
        'Đã đối chiếu, không phải hoàn (1)',
      )
      expect(container.querySelector('details')?.textContent).toContain('Khớp sao kê ngày 9')
      expect(container.querySelector('details')?.textContent).not.toContain('Đã hoàn lúc')
    })
  })

  describe('khoản chuyển thiếu / chuyển muộn (0777)', () => {
    const UNDERPAID: AdminRefundRow = {
      ...NEEDED,
      reason: 'underpaid_review',
      amountVnd: 10_000,
      orderStatus: 'pending',
    }
    const LATE: AdminRefundRow = { ...UNDERPAID, id: DONE.id, reason: 'late_review' }
    const PAID_WARNING = 'Đơn này đã có một khoản được xác nhận'
    const button = (name: string) =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === name)!

    it('nằm ở "Cần đối chiếu", nhãn riêng từng lý do, hiện tiền về so với tiền đơn và trạng thái đơn', async () => {
      fetchMock.mockReturnValueOnce(
        respond({
          refunds: [UNDERPAID, LATE, { ...LATE, id: 'x', amountVnd: 99_000 }],
        }),
      )
      await render()
      expect(container.querySelector('h4')?.textContent).toBe('Cần hoàn tiền (0)')
      expect(container.querySelector('h5')?.textContent).toBe('Cần đối chiếu (3)')
      const items = Array.from(container.querySelectorAll('[data-refund-review] li')).map(
        (li) => li.textContent ?? '',
      )
      expect(items[0]).toContain('10.000 đ')
      expect(items[0]).toContain('99.000 đ (khoản về thiếu 89.000 đ)')
      expect(items[0]).toContain('Chờ trả')
      expect(items[0]).toContain('Khách chuyển thiếu')
      expect(items[1]).toContain('sau hạn trả')
      expect(items[1]).toContain('khoản về thiếu 89.000 đ')
      expect(items[2]).toContain('99.000 đ (khoản về đủ)')
      expect(container.textContent).not.toContain(PAID_WARNING)
    })

    it.each(['Không phải hoàn', 'Đã hoàn tiền'])(
      'đơn đã được trả ⇒ cảnh báo ngay tại dòng và trong bước xác nhận "%s"',
      async (open) => {
        fetchMock.mockReturnValueOnce(respond({ refunds: [{ ...UNDERPAID, orderStatus: 'paid' }] }))
        await render()
        const input = container.querySelector<HTMLInputElement>('[data-refund-review] input')!
        const warning = document.getElementById(input.getAttribute('aria-describedby') ?? '')
        expect(warning?.textContent).toContain(PAID_WARNING)
        act(() => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
            input,
            'abc',
          )
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
        await act(async () => button(open).click())
        const group = container.querySelector('[role="group"]')!
        // Nằm trong nhãn của nhóm ⇒ trình đọc màn hình đọc khi tiêu điểm vào nút xác nhận.
        const label = document.getElementById(group.getAttribute('aria-labelledby') ?? '')
        expect(label?.textContent).toContain(PAID_WARNING)
      },
    )

    /** Gõ ghi chú vào khoản đầu tiên rồi mở bước xác nhận; trả về nhãn của bước đó. */
    async function openConfirm(name: string): Promise<string> {
      const input = container.querySelector<HTMLInputElement>('[data-refund-review] input')!
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'a')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => button(name).click())
      const group = container.querySelector('[role="group"]')!
      return document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent ?? ''
    }

    // Khách chuyển 50.000 rồi bù 49.000, admin khớp tay từ CẢ HAI: tiêu chí phải là "đã được tính cho đơn
    // chưa". Hỏi "có phải một khoản khác không" thì admin hoàn nhầm khoản thứ hai cho đơn đã cấp gói.
    it('hai khoản thiếu cộng đủ, đơn đã khớp tay ⇒ không dòng nào bảo hoàn chỉ vì có khoản khác', async () => {
      fetchMock.mockReturnValueOnce(
        respond({
          refunds: [
            { ...UNDERPAID, amountVnd: 50_000, orderStatus: 'paid' },
            { ...UNDERPAID, id: DONE.id, amountVnd: 49_000, orderStatus: 'paid' },
          ],
        }),
      )
      await render()
      const items = Array.from(container.querySelectorAll('[data-refund-review] li'))
      expect(items).toHaveLength(2)
      for (const li of items) {
        const warning = li.querySelector('p')?.textContent ?? ''
        expect(warning).toContain(PAID_WARNING)
        expect(warning).toContain(
          'Nếu khoản này đã được tính cho đơn (kể cả khi cộng nhiều khoản để khớp tay)',
        )
        expect(warning).toContain('không phải hoàn')
        expect(warning).toContain('Chưa được tính thì phải hoàn')
        expect(warning).not.toMatch(/một khoản khác|chính là khoản này/)
      }
    })

    it.each([
      ['Không phải hoàn', 'Chỉ tiếp tục khi khoản này đã được tính cho đơn.'],
      ['Đã hoàn tiền', 'Chỉ tiếp tục khi khoản này chưa được tính cho đơn.'],
    ])('đơn đã được trả ⇒ bước "%s" hỏi khoản đã được tính cho đơn chưa', async (name, want) => {
      fetchMock.mockReturnValueOnce(respond({ refunds: [{ ...UNDERPAID, orderStatus: 'paid' }] }))
      await render()
      const label = await openConfirm(name)
      expect(label).toContain(want)
      expect(label).not.toMatch(/một khoản khác|chính là khoản này/)
    })

    it.each([
      ['pending', 'Khách chưa được cấp gói cho đơn này.'],
      ['failed', 'Khách chưa được cấp gói cho đơn này.'],
      ['cancelled', 'Đơn này đã huỷ, không cấp gói được nữa: khoản này phải hoàn cho khách.'],
      ['expired', 'Tài khoản của đơn này đã xoá, không cấp gói được nữa: khoản này phải hoàn cho'],
    ] as const)(
      'đơn %s ⇒ bước "Không phải hoàn" nhắc hậu quả; bước "Đã hoàn tiền" thì không',
      async (orderStatus, want) => {
        fetchMock.mockReturnValueOnce(respond({ refunds: [{ ...UNDERPAID, orderStatus }] }))
        await render()
        expect(await openConfirm('Không phải hoàn')).toContain(want)
        await act(async () => button('Quay lại').click())
        await act(async () => button('Đã hoàn tiền').click())
        expect(container.querySelector('[role="group"]')?.textContent).not.toContain(want)
      },
    )

    it('khoản đã đóng không còn cảnh báo; khoản chắc chắn phải hoàn cũng không', async () => {
      fetchMock.mockReturnValueOnce(
        respond({
          refunds: [
            { ...NEEDED, reason: 'duplicate_payment', orderStatus: 'paid' },
            { ...DONE, reason: 'late_review', status: 'not_needed', orderStatus: 'paid' },
          ],
        }),
      )
      await render()
      expect(container.textContent).not.toContain(PAID_WARNING)
      expect(container.querySelector('h5')).toBeNull()
    })

    it('đổi refreshKey (vừa khớp tay một đơn) ⇒ tải lại, trạng thái đơn mới, ghi chú đang gõ còn nguyên', async () => {
      fetchMock
        .mockReturnValueOnce(respond({ refunds: [UNDERPAID] }))
        .mockReturnValueOnce(respond({ refunds: [{ ...UNDERPAID, orderStatus: 'paid' }] }))
      await render()
      const input = container.querySelector<HTMLInputElement>('input')!
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'dở')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await render(1)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(container.textContent).toContain(PAID_WARNING)
      expect(container.querySelector('input')?.value).toBe('dở')
    })
  })

  it('lỗi tải ⇒ thông báo + Thử lại', async () => {
    fetchMock.mockReturnValueOnce(respond({ error: 'x' }, 500))
    await render()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Không tải được danh sách cần hoàn tiền',
    )
    fetchMock.mockReturnValueOnce(respond({ refunds: [NEEDED] }))
    const retry = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Thử lại',
    )!
    await act(async () => retry.click())
    await act(async () => {})
    expect(container.querySelector('h4')?.textContent).toBe('Cần hoàn tiền (1)')
  })
})
