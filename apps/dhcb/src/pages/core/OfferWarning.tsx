import { ShieldAlert } from 'lucide-react'

// Cảnh báo phí dùng chung cho danh sách ưu đãi và trang hướng dẫn đăng ký. `id` để nút/liên kết
// liên quan trỏ tới bằng aria-describedby.
export default function OfferWarning({ vi, id }: { vi: boolean; id: string }) {
  return (
    <aside
      id={id}
      className="rounded-2xl border border-line-strong bg-surface-raised p-4 text-sm leading-relaxed"
    >
      <h2 className="mb-1 flex items-center gap-2 font-bold">
        <ShieldAlert size={18} aria-hidden="true" />
        {vi ? 'Tránh phát sinh phí' : 'Avoid unexpected charges'}
      </h2>
      {vi
        ? 'Kiểm tra giá sau ưu đãi. Nếu không muốn trả phí, hãy tắt gia hạn, hủy dịch vụ và xóa tài nguyên tính phí đúng hạn. Sau khi đăng ký, nên khóa thẻ nếu không cần dùng. Khóa thẻ có thể không chặn khoản thu định kỳ. Trong phạm vi pháp luật cho phép, DHCB không chịu trách nhiệm về phí do nhà cung cấp thu.'
        : 'Check the price after the offer. To avoid charges, disable renewal, cancel services and delete billable resources on time. Consider locking your card after signup if unused. Recurring charges may still go through. To the extent permitted by law, DHCB is not liable for provider fees.'}
    </aside>
  )
}
