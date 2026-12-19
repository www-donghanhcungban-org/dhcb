import { z } from 'zod'

export const groups = {
  startup: ['Startup', 'Startups'],
  new: ['Khách hàng mới', 'New customers'],
  education: ['Giáo dục', 'Education'],
  nonprofit: ['Phi lợi nhuận', 'Nonprofits'],
  business: ['Doanh nghiệp', 'Businesses'],
} as const

// Chỉ URL trong danh mục này được tải và mở. Phản hồi AI không có trường URL.
export const programs = {
  activate: {
    brand: 'AWS',
    name: 'Activate',
    group: 'startup',
    terms: ['Startup đủ điều kiện theo từng gói', 'Eligibility varies by startup tier'],
    signal: 'AWS Activate Credits',
    url: 'https://aws.amazon.com/startups/credits/',
  },
  gcp: {
    brand: 'Google Cloud',
    name: 'Google for Startups',
    group: 'startup',
    terms: ['Mức hỗ trợ tùy giai đoạn và lĩnh vực', 'Credits depend on stage and sector'],
    signal: 'credits',
    url: 'https://cloud.google.com/startup',
  },
  ms: {
    brand: 'Microsoft',
    name: 'Microsoft for Startups',
    group: 'startup',
    terms: ['Mức tín dụng tăng theo điều kiện của Azure', 'Credits depend on Azure eligibility'],
    signal: 'Startup credits',
    url: 'https://www.microsoft.com/en-us/startups',
  },
  cf: {
    brand: 'Cloudflare',
    name: 'Cloudflare for Startups',
    group: 'startup',
    terms: ['Mức tín dụng tùy hạng hồ sơ', 'Credits depend on your funding tier'],
    signal: 'in credits',
    url: 'https://www.cloudflare.com/startups/',
  },
  do: {
    brand: 'DigitalOcean',
    name: 'DigitalOcean Startups',
    group: 'startup',
    terms: ['Áp dụng cho startup được chọn', 'For selected startups'],
    signal: 'credits',
    url: 'https://www.digitalocean.com/startups',
  },
  mongo: {
    brand: 'MongoDB',
    name: 'MongoDB for Startups',
    group: 'startup',
    terms: ['Mức hỗ trợ tùy giai đoạn gọi vốn', 'Benefits vary by funding stage'],
    signal: 'Atlas credits',
    url: 'https://www.mongodb.com/solutions/startups',
  },
  vercel: {
    brand: 'Vercel',
    name: 'Vercel X',
    group: 'startup',
    terms: ['Dành cho nhà sáng lập giai đoạn đầu', 'For early-stage founders'],
    signal: 'credits',
    url: 'https://vercel.com/x',
  },
  notion: {
    brand: 'Notion',
    name: 'Notion for Startups',
    group: 'startup',
    terms: ['Tài khoản chưa trả phí, tùy đối tác', 'Non-paying accounts, subject to partnership'],
    signal: 'months free',
    url: 'https://www.notion.com/startups',
  },
  oci: {
    brand: 'Oracle',
    name: 'Oracle Cloud Free Tier',
    group: 'new',
    terms: ['Các dịch vụ đủ điều kiện dùng thử', 'Eligible trial services only'],
    signal: 'free credit',
    url: 'https://www.oracle.com/cloud/free/',
  },
  google: {
    brand: 'Google Cloud',
    name: 'Google Cloud Free',
    group: 'new',
    terms: ['Khách hàng Google Cloud mới', 'New Google Cloud customers'],
    signal: 'free credit',
    url: 'https://cloud.google.com/free',
  },
  aws: {
    brand: 'AWS',
    name: 'AWS Free Tier',
    group: 'new',
    terms: [
      'Tài khoản mới, có thể cần hoàn thành nhiệm vụ',
      'New accounts, qualifying actions may apply',
    ],
    signal: 'in credits',
    url: 'https://aws.amazon.com/free/',
  },
  pack: {
    brand: 'GitHub',
    name: 'Student Developer Pack',
    group: 'education',
    terms: ['Cần xác minh tư cách học sinh, sinh viên', 'Student verification required'],
    signal: 'Free GitHub Pro',
    url: 'https://education.github.com/pack',
  },
  azure: {
    brand: 'Microsoft',
    name: 'Azure for Students',
    group: 'education',
    terms: ['Sinh viên đủ điều kiện theo quy định Azure', 'Eligible college students'],
    signal: 'Azure credits',
    url: 'https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p/',
  },
  canva: {
    brand: 'Canva',
    name: 'Canva Education',
    group: 'education',
    terms: ['Giáo viên và học sinh phổ thông đủ điều kiện', 'Eligible K–12 teachers and students'],
    signal: 'free for eligible',
    url: 'https://www.canva.com/en_in/education/eligibility-guidelines/',
  },
  team: {
    brand: 'GitHub',
    name: 'GitHub Team',
    group: 'nonprofit',
    terms: ['Tổ chức phi lợi nhuận đã xác minh', 'Verified nonprofit organizations'],
    signal: 'free GitHub Team',
    url: 'https://docs.github.com/en/nonprofit/nonprofit-teams-plan/getting-started-with-the-github-team-plan-for-nonprofits',
  },
  fpt: {
    brand: 'FPT Cloud',
    name: 'FPT Cloud',
    group: 'business',
    terms: ['Theo điều kiện từng chương trình tại Việt Nam', 'Vietnam campaign terms apply'],
    signal: 'ưu đãi',
    url: 'https://fptcloud.com/khuyen-mai/',
  },
} as const

export type Program = keyof typeof programs
export const ids = Object.keys(programs) as Program[]
export const offerSchema = z.object({
  id: z.enum(ids),
  benefit: z.string().min(4).max(200),
  condition: z.string().min(4).max(200),
  checkedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
})
export type Offer = z.infer<typeof offerSchema>
export const snapshotSchema = z
  .array(offerSchema)
  .max(ids.length)
  .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length)
// Hạn giữ ưu đãi KHÔNG công bố hạn đăng ký khi không kiểm lại được (quét hỏng, nguồn chặn…).
// Trước đây mọi ưu đãi bị ẩn sau 72 giờ kể từ lần khớp cuối, nên quét hỏng vài ngày là cả danh sách
// biến mất dù ưu đãi còn hạn (2026-12-19). Nay: ưu đãi CÓ hạn thì giữ tới đúng hạn đó; ưu đãi không
// có hạn thì giữ tối đa 14 ngày. Ưu đãi bị thu hồi thật vẫn ẩn ngay vì lượt quét sau gỡ nó khỏi danh sách.
export const undatedGraceMs = 14 * 24 * 3600000
export function currentOffers(rows: Offer[], now = Date.now()) {
  return rows.filter((row) => {
    const age = now - Date.parse(row.checkedAt)
    if (age < 0) return false
    if (row.expiresAt) return Date.parse(row.expiresAt) > now
    return age < undatedGraceMs
  })
}

// ── Hướng dẫn đăng ký (tiếng Việt, do Claude Sonnet viết từ trang chính thức) ──────────────────
// Văn bản thuần, không liên kết: nút "Mở trang chính thức" luôn lấy URL từ `programs`, không bao
// giờ từ câu trả lời của AI. `basis` = băm (16 ký tự hex) của văn bản nguồn đã dùng, để biết khi nào
// trang đổi mà cần viết lại; `generatedAt` hiện cho người đọc biết hướng dẫn tóm tắt vào ngày nào.
// Văn bản AI không được mang liên kết, email hay thẻ HTML: người đọc chỉ bấm được URL trong `programs`.
const guideText = (max: number) =>
  z
    .string()
    .trim()
    .min(4)
    .max(max)
    .refine((text) => !/https?:|www\.|@|[<>]/i.test(text))
export const guideSchema = z.object({
  id: z.enum(ids),
  summary: guideText(400),
  eligibility: z.array(guideText(240)).max(6),
  steps: z
    .array(z.object({ title: guideText(90), detail: guideText(420) }))
    .min(2)
    .max(8),
  documents: z.array(guideText(200)).max(6),
  cautions: z.array(guideText(300)).min(1).max(5),
  notStated: z.array(guideText(240)).max(4),
  generatedAt: z.iso.datetime(),
  basis: z.string().regex(/^[0-9a-f]{16}$/),
})
export type Guide = z.infer<typeof guideSchema>
export const guidesSchema = z
  .array(guideSchema)
  .max(ids.length)
  .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length)
export function isProgram(value: string): value is Program {
  return Object.hasOwn(programs, value)
}
