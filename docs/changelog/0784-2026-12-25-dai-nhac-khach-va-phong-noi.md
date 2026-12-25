# 0784 · Dải nhắc đọc được ở giao diện sáng, thẻ hỗ trợ theo khách sang tài khoản

Ngày 25/12/2026 · tiếp theo 0779 và 0780

## Đã làm

- **Chữ ở ba dải nhắc đọc được ở mọi giao diện** (khách vãng lai, gói sắp hết hạn, khuyến mãi sắp hết). Ở Blue sky và Nhi
  đồng, chữ gần trùng nền.
  - Nguyên nhân: thang màu `zinc` của dự án đảo theo giao diện (`packages/core-ui/theme.css`). `theme-light:text-zinc-800`
    viết với ý "đậm lên cho nền sáng" nhưng ở đó lại là màu xám rất nhạt. Nay dùng token `text-content`.
  - Tương phản của chữ trên nền thật (ngưỡng AAA là 7:1):

    | Giao diện | Trước  | Sau    |
    | --------- | ------ | ------ |
    | Blue sky  | 1,06:1 | 13,6:1 |
    | Nhi đồng  | 1,09:1 | 10,3:1 |
    | Xanh đêm  | 14,5:1 | 16,3:1 |

  - Liên kết và nút đóng khi rê chuột cũng từng mờ đi (1,2:1), nay 13:1 trở lên. Nút đóng lúc thường từ 4,3:1 lên 6,2:1.
  - Dải khuyến mãi nổi trên trang mà nền trong suốt nên chữ của trang lẫn vào chữ của dải; nay nền đặc.
- **Cùng nguyên nhân ở nơi khác:** `text-zinc-950` trên nút màu đặc là chữ tối ở Xanh đêm nhưng gần trắng ở giao diện sáng
  (khoảng 2–2,7:1). Đổi sang chữ tối cố định `text-[#09090b]` ở: xuất Action Canvas và hai nút trên trang Action Canvas, Cung điện ký ức (bốn
  chỗ), Mesh Health, sơ đồ kết hợp từ, bài luyện ngắn (hai nút), thẻ giáo trình nhỏ, nút trong Thao tác nhanh. Biểu tượng "Cài đặt môn" ở trang Tiếng Anh và chữ gợi ý
  trong ô thêm việc ở Ghi chú cũng được sửa.
- **Khách đang luyện nói có thẻ số hỗ trợ rồi đăng nhập ở thẻ trình duyệt khác thì thẻ còn nguyên**, chuyển sang hộp chung. Trước đây
  phòng nói đóng và thẻ mất theo. Phòng nói vẫn đóng như cũ vì lượt ghi âm và lưu lịch sử gắn với một tài khoản. Tài khoản đăng xuất
  hoặc bị thay thì cả phòng lẫn thẻ đều mất.
- **Máy chủ lỗi lúc hỏi lại phiên thì ứng dụng tự hỏi lại** (`apps/dhcb/src/lib/sessionRetry.ts`). Trước đây ứng dụng giữ người đang dùng
  mà không hỏi nữa cho tới sự kiện kế tiếp.
  - Hỏi lại sau 5 giây, rồi giãn gấp đôi, trần 5 phút: tối đa 3 lần trong phút đầu sau lần hỏng. `/api/auth` nhận 10 lượt mỗi phút cho
    một IP, dùng chung với đăng nhập và đăng xuất.
  - Có mạng lại thì hỏi ngay, nhưng hai lần cách nhau ít nhất 10 giây để mạng chập chờn không dội máy chủ. Trang đang ẩn thì chờ tới lúc mở lại.
  - Dừng khi biết là ai, khi phiên hết, khi đăng xuất, khi trang đóng.

## Vì sao cổng a11y không bắt được

- Vòng quét theo trang đăng nhập bằng tài khoản miễn phí, không có khuyến mãi nên không dải nào hiện ra. Thêm
  `e2e/a11y-banners.spec.ts`: ba dải × ba giao diện ở 360x640, đo tương phản với nền thật, kể cả khi rê chuột.
- Phép quét mã nguồn `scripts/fixed-color-contrast-audit.ts` chỉ xét `text-zinc-*` không có tiền tố và bỏ qua mọi dòng có nền đặc. Nay nó xét
  thêm `theme-light:text-zinc-*` (cả `hover:`) và đo `text-zinc-900/950` với nền đặc cùng dòng.

## Còn treo

- Biểu tượng (không phải chữ) `text-zinc-950` trên nền dải màu vẫn gần trắng ở giao diện sáng: nút Đồng Hành ở thanh dưới, hai ô lớn ở trang
  Tiếng Anh. Có nhãn chữ đi kèm nên giữ; đổi màu là đổi diện mạo thanh điều hướng.
- Phép quét mã nguồn không đo chữ trên nền dải màu, hoặc nền nằm ở thẻ cha.
- Mở trang đúng lúc máy chủ lỗi thì vẫn vào như khách và không tự hỏi lại, như trước.
- Máy chủ nhận yêu cầu hỏi phiên mà không trả lời thì chỉ hỏi tiếp khi trình duyệt tự bỏ yêu cầu đó.

## Đường lùi

Hoàn tác PR. Không đổi máy chủ, không đổi dữ liệu.

## Kiểm chứng

- `AuthProvider.test.tsx`: nhịp hỏi trong 25 phút, mất mạng, 401, đăng xuất ở thẻ này và thẻ khác, đăng xuất giữa lúc chờ, gỡ trang, mạng chập
  chờn, trang ẩn, xác nhận phiên chen ngang.
- `safetyNotice.mounted.test.tsx` và `e2e/safety-notice.spec.ts` (360x640, 390x844): khách đăng nhập, tài khoản đăng xuất, bị thay, bị thay trước khi
  màn kịp vẽ, đã sang phòng mới.
- Các ca chính đỏ trên mã cũ.
