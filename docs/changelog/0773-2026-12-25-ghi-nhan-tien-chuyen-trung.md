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
  - mã giao dịch đang là chứng từ của một đơn khác: không ghi sổ, log `SEPAY_PAYMENT_TXN_OF_OTHER_ORDER`;
  - lỗi CSDL khi ghi: 500 để SePay gửi lại.
- **Migration `0099_payment_refunds_duplicate.sql`** thêm hai lý do trên và trạng thái đóng `not_needed`
  (đã đối chiếu, không phải hoàn): một chiều từ `needed`, chỉ cho `manual_match_review`, bắt buộc đủ người,
  thời điểm, ghi chú. Dòng đã đóng vẫn cấm sửa và xoá.
- **API admin** thêm hành động `mark-not-needed`, cùng kiểm quyền và giới hạn tần suất với `mark-refunded`,
  log `PAYMENT_REFUND_NOT_NEEDED`.
- **/admin:** nhãn cho hai lý do mới; nhóm riêng "Cần đối chiếu", không tính vào số "Cần hoàn tiền".
  Nhóm này có nút "Không phải hoàn" và "Đã hoàn tiền", cả hai cần ghi chú và một bước xác nhận, dùng được
  bằng bàn phím. Khoản đã đóng gom vào "Đã đối chiếu, không phải hoàn".
- **Danh sách hoàn tiền** xếp khoản chắc chắn phải hoàn trước khoản cần đối chiếu, để giới hạn 100 dòng
  không che khoản phải hoàn.
- **CI:** job `sql-prepare` chạy thêm `payment-cancel.integration.test.ts` trên Postgres 16.
- Cập nhật đặc tả `docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md` (mục ⑦), README migration và skill
  `financial-security-sentinel` (cả bản gương).

## Quyết định

- **Đơn khớp tay không gọi là "chuyển trùng".** Khớp tay ghi `provider_txn_id = MANUAL_<id đơn>` (không phải
  null), không giữ mã giao dịch ngân hàng. Khoản về sau có thể là chính khoản đã đối chiếu, tới muộn, hoặc
  khoản thứ hai. Bỏ qua thì có thể mất dấu tiền của khách; ghi "trùng" thì có thể hoàn nhầm. Nên ghi vào sổ
  với lý do "cần đối chiếu". Mã `MANUAL_…` và mã trống xử lý như nhau.
- **Tiền tố `MANUAL_` có một nhà** (`manualMatchTxnId` ở `packages/core-billing/paymentRefunds.ts`), dùng chung
  cho đường khớp tay và webhook.
- **Trạng thái mới dùng lại ba cột `refunded_at`, `refunded_by`, `refund_note`** cho thời điểm, người và ghi
  chú đóng dòng, không thêm cột. Đổi lại, tính tiền đã hoàn phải lọc `status = 'refunded'`; không có mã nào
  hiện tính theo `refunded_at`.
- **Mã giao dịch của đơn khác không vào sổ.** Tiền đó đã được tính cho đơn kia; ghi vào đây là hoàn nhầm.
  Điều kiện nằm ngay trong câu INSERT. Đơn đã huỷ và tài khoản đã xoá giữ hành vi cũ.

## Triển khai và đường lùi

- Deploy áp migration trước khi nạp lại server. Các CHECK mới là tập cha của CHECK cũ nên mã cũ vẫn chạy.
- Lùi: chỉ lùi mã, giữ CHECK rộng. Màn /admin bản cũ không đọc được danh sách khi đã có dòng mang lý do
  hoặc trạng thái mới; câu SQL xem tay ghi ở đầu file migration. Trang /admin đang mở từ trước lúc deploy
  cần tải lại.

## Còn treo

- Khoản chuyển thiếu về TRƯỚC khi đơn được trả bằng một khoản khác hiện chỉ có trong log
  (`SEPAY_PAYMENT_INSUFFICIENT`), chưa có dòng trong sổ.
- Khoản trùng về TRƯỚC đợt này không được bổ sung tự động; muốn tìm lại phải đối chiếu sao kê với bảng đơn.

## Kiểm chứng

- Test viết trước, đỏ trên mã cũ rồi xanh: `payment-webhook.test.ts`, `paymentRefunds.test.ts`,
  `AdminRefundQueue.test.tsx`, `admin-payments.refunds.test.ts`.
- PostgreSQL 16.15 thật, áp đủ 102 migration: `payment-cancel.integration.test.ts` 23/23 xanh, gồm chuyển hai
  lần, đơn khớp tay, đóng khoản đối chiếu, hai admin đóng cùng lúc, mã giao dịch của đơn khác. `check:sql`
  exit 0.
- Migration `0099`: áp lại không đổi ràng buộc nào; phiên khác đang ghi thì chờ 5 giây rồi bỏ, CHECK cũ còn
  nguyên, áp lại được; đường lùi trong tệp chạy được khi chưa có dòng mới và tự báo lỗi khi đã có.
- `e2e/account-pending-payment.spec.ts` 6/6, gồm luồng "Không phải hoàn" chỉ dùng bàn phím và axe AA ở hai
  theme. Đã xem ảnh chụp nhóm "Cần đối chiếu" ở 1440px và 390px (dữ liệu giả).
