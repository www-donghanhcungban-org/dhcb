// JumpNav — hàng liên kết neo đầu trang dài, để tới thẳng mục cần thay vì cuộn (Tầng 8b câu 2).
// Đích phải có `id` tương ứng và lớp `scroll-mt-20` để tiêu đề không khuất sau header dính.
export interface JumpNavItem {
  id: string
  label: string
}

export default function JumpNav({
  items,
  label = 'Mục lục trang',
}: {
  items: readonly JumpNavItem[]
  label?: string
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          className="tap-44 inline-flex items-center whitespace-nowrap rounded-full border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-accent-500/60 hover:text-white"
        >
          {item.label}
        </a>
      ))}
    </nav>
  )
}
