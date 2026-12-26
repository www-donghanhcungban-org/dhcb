# Việc cần làm trước khi công bố hai bản nháp

## Chủ dự án quyết

1. Tên và địa chỉ đơn vị vận hành.
2. Một email liên hệ. Hiện mỗi nơi một khác (chân trang hub, `SECURITY.md`, `README.md`).
3. Tuổi phải có người giám hộ đồng ý, và có nhận người dưới tuổi đó không.
4. Nhà gửi thư đang dùng trên máy chủ; Sentry và Cloudflare Insights có bật không.

## Mã còn thiếu so với điều một chính sách thường hứa

1. Thư nhắc học không có cách huỷ nhận (`apps/server/src/api/_lib/emailReminders.ts`).
2. Đăng ký chưa có bước đồng ý; app chưa có trang chính sách và liên kết tới nó.
3. Không có cổng tuổi hay đồng ý của phụ huynh, dù có nhóm tuổi "nhi đồng".
4. Sao lưu chỉ mã hoá khi máy chủ có `ENV_BACKUP_PASSPHRASE`.

## Cần người hiểu luật xem

Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 (hiệu lực 2026-01-01) và Nghị định 356/2025. Đặc biệt: chuyển dữ liệu ra nước
ngoài (các bên AI) có thể phải lập hồ sơ đánh giá tác động; dữ liệu vị trí và theo dõi hành vi có thể thuộc loại nhạy
cảm, cần đồng ý riêng; thời hạn trả lời yêu cầu; tuổi và cách xin đồng ý với trẻ em.
