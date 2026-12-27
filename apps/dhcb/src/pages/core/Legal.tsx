// Trang Chính sách quyền riêng tư và Điều khoản sử dụng. Nội dung ở src/content/*.md — đổi cách xử lý
// dữ liệu trong mã thì sửa nội dung theo.
import { MAIN_CONTENT_ID } from '@core/PageShell'
import Layout from '../../components/Layout'
import LessonProse from '../../components/programming/LessonProse'
import privacy from '../../content/quyen-rieng-tu.md?raw'
import terms from '../../content/dieu-khoan.md?raw'
import { usePageTitle } from '../../lib/usePageTitle'

const DOCS = {
  privacy: { title: 'Chính sách quyền riêng tư', body: privacy },
  terms: { title: 'Điều khoản sử dụng', body: terms },
} as const

export default function Legal({ doc }: { doc: keyof typeof DOCS }) {
  const { title, body } = DOCS[doc]
  usePageTitle(title)
  const sections = body.split(/^## /m).filter((s) => s.trim())
  return (
    <div className="min-h-dvh bg-zinc-950">
      <Layout title={title} />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="mx-auto max-w-2xl px-4 py-6">
        <h1 className="text-2xl font-bold text-zinc-100">{title}</h1>
        <p className="mt-2 read-body text-zinc-200">
          Đơn vị vận hành: Đồng Hành Cùng Bạn. Liên hệ: admin@donghanhcungban.org. Hiệu lực từ
          26/12/2026.
        </p>
        {sections.map((section) => {
          const [heading, ...rest] = section.split('\n')
          return (
            <section key={heading} className="mt-6 space-y-2">
              <h2 className="text-lg font-semibold text-zinc-100">{heading}</h2>
              <LessonProse text={rest.join('\n').trim()} />
            </section>
          )
        })}
      </main>
    </div>
  )
}
