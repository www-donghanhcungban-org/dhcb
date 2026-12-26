import { describe, expect, it } from 'vitest'
import { buildDonationNote, maskDonorName, parseDonation } from './donation.js'

describe('buildDonationNote', () => {
  it('không tên → đúng nội dung gốc', () => {
    expect(buildDonationNote('')).toBe('UNG HO CONG DONG')
    expect(buildDonationNote('  123 !!')).toBe('UNG HO CONG DONG')
  })
  it('bỏ dấu, viết hoa, cắt còn 20 ký tự', () => {
    expect(buildDonationNote('Nguyễn Văn Đức')).toBe('UNG HO CONG DONG TEN NGUYEN VAN DUC HET')
    expect(buildDonationNote('a'.repeat(40))).toBe(`UNG HO CONG DONG TEN ${'A'.repeat(20)} HET`)
  })
  it('tên trông như mã đơn thì bỏ tên', () => {
    expect(buildDonationNote('DHCBABCDEFGH')).toBe('UNG HO CONG DONG')
  })
})

describe('maskDonorName', () => {
  it('mỗi từ chỉ giữ chữ cái đầu', () => {
    expect(maskDonorName('NGUYEN VAN AN')).toBe('N*** V*** A***')
  })
})

describe('parseDonation', () => {
  it('lấy tên đã che, bỏ phần ngân hàng nối thêm', () => {
    expect(parseDonation('MBVCB.123 UNG HO CONG DONG TEN NGUYEN AN HET FT2612 CT tu 999')).toEqual({
      name: 'N*** A***',
    })
  })
  it('không điền tên → ẩn danh, không lấy nhầm chữ ngân hàng nối thêm', () => {
    expect(parseDonation('UNG HO CONG DONG TRAN THI B chuyen tien')).toEqual({ name: null })
  })
  it('không phải khoản đóng góp → null', () => {
    expect(parseDonation('tra tien com')).toBeNull()
    expect(parseDonation(null)).toBeNull()
  })
})
