# Danh sách người đóng góp

**Trạng thái:** Approved for implementation. Chủ dự án yêu cầu trong phiên ngày 2026-12-26: "có danh sách
người đóng góp, che đi phần lớn thông tin cá nhân"; chọn: tự ghi từ SePay; mỗi dòng gồm tên đã che, số tiền,
ngày.

## ① Phạm vi

- Trang `/dong-gop` hiện 50 khoản đóng góp mới nhất.
- Admin ẩn hoặc hiện lại từng dòng.

KHÔNG làm: bảng xếp hạng, quyền lợi cho người góp, lưu tên thật hay nội dung chuyển khoản gốc.

## ② Quyết định

1. SePay không gửi riêng tên người chuyển. Trang có ô "Tên hiển thị" (không bắt buộc), ghép vào nội dung mã
   QR theo khuôn `UNG HO CONG DONG TEN <tên> HET`. Không điền thì hiện "Ẩn danh".
2. Tên được che trước khi lưu: mỗi từ giữ chữ cái đầu (`N*** V*** A***`).
3. Webhook chỉ ghi khoản tiền vào, không có mã đơn, nội dung chứa `UNG HO CONG DONG`. Chống trùng theo mã
   giao dịch SePay.
4. Không liên kết với tài khoản.

## ③ Dữ liệu và API

Bảng `public.donations(id, provider_txn_id unique, display_name null, amount_vnd, hidden, received_at)`
(migration `0102`, chỉ thêm). `GET /api/contributors` công khai, giới hạn tần suất, không trả mã giao dịch.
`GET|POST /api/admin-donations` chỉ admin.

## ④ Tiêu chí chấp nhận

- **AC-1** Tên thật không nằm trong CSDL, log hay phản hồi API.
- **AC-2** SePay gửi lại cùng giao dịch không tạo dòng thứ hai.
- **AC-3** Dòng đã ẩn không xuất hiện công khai.
- **AC-4** Khoản có mã đơn đi đường cũ, không vào danh sách.
- **AC-5** Trang có trạng thái tải, rỗng, lỗi; đạt cổng a11y.

## ⑤ Rủi ro và đường lùi

- Chữ cái đầu cùng số tiền và ngày có thể để người quen đoán ra; chỉ người tự điền tên mới có chữ cái đầu.
- Đường lùi: hoàn nguyên PR; bảng mới để lại không ảnh hưởng gì.
