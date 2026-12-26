# 0794 — 2026-12-26 — Danh sách người đóng góp

Chủ dự án yêu cầu có danh sách người đóng góp, che phần lớn thông tin cá nhân. Đặc tả:
`docs/specs/2026-12-26-danh-sach-dong-gop.md`.

## Đã làm

- Trang `/dong-gop`: ô "Tên hiển thị" (không bắt buộc) ghép vào nội dung mã QR; danh sách 50 khoản mới nhất
  gồm tên đã che, số tiền, ngày.
- Webhook SePay ghi khoản đóng góp vào `public.donations` (migration `0102`), chống trùng theo mã giao dịch.
- Admin ẩn hoặc hiện lại từng dòng ở tab "Người dùng, Thanh toán & Từ cấm".

## Quyết định

- Tên được che trước khi lưu; CSDL không giữ tên thật hay nội dung chuyển khoản.
- Đường lùi: hoàn nguyên PR; bảng mới để lại không ảnh hưởng gì.

## Chưa làm

- Chưa thử với giao dịch thật: ngân hàng có thể cắt ngắn nội dung, khi đó khoản hiện là "Ẩn danh".
