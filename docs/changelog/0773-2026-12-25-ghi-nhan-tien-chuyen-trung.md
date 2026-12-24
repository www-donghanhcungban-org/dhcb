# 0773 · Ghi nhận khoản chuyển trùng để hoàn tiền

Ngày 25/12/2026 · PR chưa có số · nối tiếp hàng chờ hoàn tiền (`0546`)

Khách chuyển khoản hai lần cho cùng một đơn thì khoản thứ hai trước đây không để lại dòng nào trong hàng
chờ hoàn tiền. Từ đợt này mọi khoản về cho đơn đã trả đều được phân loại và ghi lại.

## Đã làm

- **Webhook SePay** so mã giao dịch với `payments.provider_txn_id` khi đơn đã `paid`, ở cả nhánh đọc đầu
  lẫn nhánh thua đua UPDATE:
  - cùng mã: 200, không ghi gì (SePay gửi lặp);
  - khác mã: một dòng `payment_refunds` lý do `duplicate_payment`, log `SEPAY_PAYMENT_DUPLICATE`, không cấp
    thêm gói;
  - đơn admin khớp tay: một dòng lý do `manual_match_review`, log `SEPAY_PAYMENT_AFTER_MANUAL_MATCH`;
  - lỗi CSDL khi ghi: 500 để SePay gửi lại.
- **Migration `0099_payment_refunds_duplicate.sql`** nới CHECK của cột `reason`.
- **/admin:** nhãn cho hai lý do mới; nhóm riêng "Cần đối chiếu", không tính vào số "Cần hoàn tiền".
- Cập nhật đặc tả `docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md` (mục ⑦), README migration và skill
  `financial-security-sentinel` (cả bản gương).

## Quyết định

- **Đơn khớp tay không gọi là "chuyển trùng".** Khớp tay ghi `provider_txn_id = MANUAL_<id đơn>` (không phải
  null), không giữ mã giao dịch ngân hàng. Khoản về sau có thể là chính khoản đã đối chiếu, tới muộn, hoặc
  khoản thứ hai. Bỏ qua thì có thể mất dấu tiền của khách; ghi "trùng" thì có thể hoàn nhầm. Nên ghi vào sổ
  với lý do "cần đối chiếu". Mã `MANUAL_…` và mã trống xử lý như nhau.
- **Tiền tố `MANUAL_` có một nhà** (`manualMatchTxnId` ở `packages/core-billing/paymentRefunds.ts`), dùng chung
  cho đường khớp tay và webhook.

## Triển khai và đường lùi

- Deploy áp migration trước khi nạp lại server. CHECK mới là tập cha của CHECK cũ nên mã cũ vẫn chạy.
- Lùi: chỉ lùi mã, giữ CHECK rộng. Màn /admin bản cũ không đọc được danh sách khi đã có dòng mang lý do mới;
  câu SQL xem tay ghi ở đầu file migration. Trang /admin đang mở từ trước lúc deploy cần tải lại.

## Còn treo

- Sổ chỉ có `needed → refunded`: khoản đối chiếu xong mà không phải hoàn chưa có cách đóng, để nguyên dòng.
- Khoản trùng về TRƯỚC đợt này không được bổ sung tự động; muốn tìm lại phải đối chiếu sao kê với bảng đơn.

## Kiểm chứng

- Test viết trước, đỏ trên mã cũ rồi xanh: `payment-webhook.test.ts`, `paymentRefunds.test.ts`,
  `AdminRefundQueue.test.tsx`, `admin-payments.refunds.test.ts`.
- `payment-cancel.integration.test.ts` thêm ba ca (chuyển hai lần, đơn khớp tay, đua song song thật) nhưng
  CHƯA chạy: máy làm việc không có PostgreSQL, và CI hiện không chạy file này. CI chỉ áp migration
  (`migrate:pg`) và PREPARE câu SQL (`check:sql`) trên Postgres 16.
