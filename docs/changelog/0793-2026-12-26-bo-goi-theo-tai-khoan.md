# 0793 — 2026-12-26 — Bỏ quyền theo gói, tính theo tài khoản

Chủ dự án yêu cầu xoá VIP và Free, mặc định dùng không giới hạn. Đặc tả:
`docs/specs/2026-12-26-bo-goi-theo-tai-khoan.md`.

## Đã làm

- Tài khoản không còn bị giới hạn lượt AI; lượt vẫn được ghi để theo dõi chi phí. Cầu dao AI và giới hạn
  tần suất giữ nguyên.
- Một bộ giọng cho mọi người; giọng Studio và ElevenLabs tắt cho tất cả.
- Bỏ chặn lượt phía ứng dụng ở trò chuyện và luyện nói, huy hiệu gói ở hồ sơ, cảnh báo mất quyền VIP khi xoá
  tài khoản.
- Gỡ tab admin "Khuyến mãi giá", "Nội dung gói" cùng bốn endpoint giá và nội dung gói không còn nơi gọi.
  Bảng CSDL giữ nguyên.

## Quyết định

- Khách chưa đăng nhập giữ hạn mức thử.
- Webhook vẫn ghi nhận tiền của đơn tạo trước đó.
- Đường lùi: hoàn nguyên PR; không đổi cơ sở dữ liệu.

## Chưa làm (lát 2)

- Thưởng "ngày không giới hạn" (mời bạn, nhiệm vụ, huy hiệu), dùng thử khi đăng ký, cấp gói và danh sách VIP
  cùng ô hạn mức theo gói ở `/admin`, kiểu `Plan` trong mã.
