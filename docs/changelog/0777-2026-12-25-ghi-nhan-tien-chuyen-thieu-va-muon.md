# 0777 · Ghi nhận khoản chuyển thiếu và chuyển muộn để đối chiếu

Ngày 25/12/2026 · nối tiếp `0773` (khoản chuyển trùng) · số `0774`–`0776` dành cho nhánh khác

Khách chuyển thiếu tiền, hoặc chuyển sau hạn trả của đơn quá 24 giờ, thì trước đây khoản đó chỉ có một dòng
log. Từ đợt này mỗi khoản có một dòng trong sổ `payment_refunds`, ở nhóm "Cần đối chiếu" của /admin.

## Đã làm

- **Webhook SePay:** khoản thiếu ghi lý do `underpaid_review`, khoản muộn ghi `late_review` (vừa muộn vừa thiếu:
  `late_review`). Vẫn KHÔNG cấp gói, đơn giữ `pending`, khách chuyển đủ sau đó vẫn khớp đơn như trước. KHÔNG
  cộng dồn các khoản thiếu. Giữ tên log `SEPAY_PAYMENT_INSUFFICIENT` và `SEPAY_PAYMENT_LATE`.
  - Gửi lặp: 200, không thêm dòng. Mã giao dịch của đơn khác: chỉ log. Lỗi CSDL: 500 để SePay gửi lại.
  - Lý do quyết theo trạng thái đọc lại dưới khoá dòng đơn: đơn vừa bị huỷ, ẩn danh, được trả hay khớp tay thì
    ghi đúng lý do của trạng thái mới.
- **Migration `0100_payment_refunds_underpaid_late.sql`:** hai lý do mới; `not_needed` dùng được cho cả ba lý do
  cần đối chiếu. Danh sách ba lý do này trong mã có một nơi: `REFUND_REVIEW_REASONS`
  (`packages/core-contracts/paymentCancel.ts`), có test canh khớp với CHECK.
- **/admin, nhóm "Cần đối chiếu":** nhãn riêng từng lý do; số tiền đơn kèm phần thiếu hoặc thừa; trạng thái đơn.
  Đơn đã được trả thì cảnh báo "Đơn này đã có một khoản được xác nhận" tại dòng và trong bước xác nhận,
  và hỏi khoản này đã được tính cho đơn chưa (khách chuyển thiếu rồi bù thì nhiều khoản cùng được tính). Đơn chờ
  trả, đã huỷ hoặc của tài khoản đã xoá thì bước "Không phải hoàn" nhắc hậu quả.
- **Khớp tay** trả thêm `openRefunds`, `refundedRefunds`; nhắc admin còn bao nhiêu khoản của đơn chưa đóng và bao
  nhiêu khoản đã hoàn cho khách từ trước. Danh sách tự tải lại.
- Cập nhật đặc tả `docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md` (mục ⑧, chờ chủ dự án duyệt khi merge),
  README migration và skill `financial-security-sentinel` (cả bản gương).

## Quyết định

- **Khoá dòng đơn bằng `for no key update`, không phải `for update`.** Ghi sổ có khoá ngoại tới đơn. Với
  `for update`, hai phiên cùng ghi một mã giao dịch có thể chờ chéo nhau; có test tái hiện.
- **Khớp tay không tự đóng dòng.** Khoản trong sổ có thể không phải khoản admin vừa khớp. Chỉ nhắc.

## Triển khai và đường lùi

- Deploy áp migration trước khi nạp lại server. CHECK mới là tập cha của CHECK ở `0099` nên mã cũ vẫn chạy.
- Lùi: chỉ lùi mã, giữ CHECK mới. Màn /admin bản cũ không đọc được danh sách khi đã có dòng mang lý do mới; câu
  SQL xem tay ghi ở đầu file migration. Trang /admin đang mở từ trước lúc deploy cần tải lại.

## Còn treo

- Khoản thiếu/muộn về TRƯỚC đợt này không được bổ sung tự động; muốn tìm lại phải đối chiếu sao kê hoặc log.
- Tiền về KHÔNG có mã đơn hoặc sai mã vẫn chỉ có trong log (`SEPAY_WEBHOOK_UNMATCHED`), ngoài phạm vi đợt này.
- Trạng thái đơn trên /admin là lúc tải danh sách. Trang mở lâu thì tải lại trước khi đóng một khoản.
- Lời nhắc "đơn có khoản đã hoàn" chỉ hiện SAU khi khớp tay, chưa hiện trước khi bấm "Xác nhận & Cấp gói".
- SePay gửi lặp cùng một giao dịch song song đúng mốc hết ân hạn: đơn có thể được trả bằng giao dịch đó mà sổ vẫn
  có dòng `late_review` cùng mã. Dòng có cảnh báo đơn đã trả; admin so mã giao dịch rồi đóng "Không phải hoàn".

## Kiểm chứng

- Test viết trước, đỏ trên mã cũ rồi xanh: `payment-webhook.test.ts`, `paymentRefunds.test.ts`,
  `AdminRefundQueue.test.tsx`, `admin-payments.refunds.test.ts`.
- PostgreSQL 17.10 thật ở máy (CI chạy bản 16): `payment-cancel.integration.test.ts` 39/39, gồm khoản thiếu đua
  với khoản đủ, với lệnh huỷ, với khớp tay, khoản muộn đua với xoá tài khoản. `check:sql` exit 0.
- Migration `0100` áp trên CSDL đang ở `0099` có dữ liệu: dòng cũ không đổi, áp lại giữ nguyên ràng buộc, chờ
  khoá 5 giây rồi bỏ, đường lùi trong tệp chạy được. Test tích hợp của bản trước đợt này 23/23 trên lược đồ mới.
- Phá thử 14 chốt: cả 14 làm test đỏ.
- `e2e/account-pending-payment.spec.ts` 8/8, gồm bàn phím, hai theme và 360px. Đã xem ảnh ở 1280px và 360px.
