// Khoản đóng góp: nội dung chuyển khoản, che tên và hợp đồng API (docs/specs/2026-12-26-danh-sach-dong-gop.md).
// Hàm thuần, dùng chung cho máy chủ và ứng dụng.
import { z } from 'zod'

/** KHÔNG được chứa khuôn mã đơn, nếu không webhook khớp nhầm thành đơn thanh toán. */
export const SUPPORT_TRANSFER_NOTE = 'UNG HO CONG DONG'
const MAX_NAME = 20
const ORDER_CODE = /(DHCB|ENVI)[A-Z0-9]{8}/

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'D').toUpperCase()

export function buildDonationNote(rawName: string): string {
  const name = plain(rawName)
    .replace(/[^A-Z ]/g, '')
    .replace(/ +/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim()
  if (!name || ORDER_CODE.test(name.replace(/ /g, ''))) return SUPPORT_TRANSFER_NOTE
  return `${SUPPORT_TRANSFER_NOTE} TEN ${name} HET`
}

/** Mỗi từ chỉ giữ chữ cái đầu. Số dấu sao cố định để không lộ độ dài. */
export function maskDonorName(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((word) => `${word[0]}***`)
    .join(' ')
}

/** `null` = không phải khoản đóng góp. Chỉ lấy tên nằm giữa TEN … HET; trả về tên ĐÃ CHE. */
export function parseDonation(content: string | null | undefined): { name: string | null } | null {
  if (!content) return null
  const text = plain(content)
  if (!/UNG ?HO ?CONG ?DONG/.test(text)) return null
  const name = /UNG ?HO ?CONG ?DONG TEN ([A-Z ]{1,30}?) HET\b/.exec(text)?.[1]
  return { name: name ? maskDonorName(name) || null : null }
}

export const ContributorSchema = z.object({
  name: z.string().nullable(),
  amountVnd: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})
export const ContributorsSchema = z.object({ contributors: z.array(ContributorSchema) })
export type Contributor = z.infer<typeof ContributorSchema>

export const AdminDonationSchema = ContributorSchema.extend({
  id: z.string().uuid(),
  hidden: z.boolean(),
})
export const AdminDonationsSchema = z.object({ donations: z.array(AdminDonationSchema) })
export type AdminDonation = z.infer<typeof AdminDonationSchema>
