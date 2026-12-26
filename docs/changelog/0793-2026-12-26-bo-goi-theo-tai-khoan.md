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

## Lát 2 — xoá thứ không còn tác dụng

Chủ dự án: "xóa những thứ không còn tác dụng khi gỡ bỏ trả phí".

- Xoá thưởng "ngày không giới hạn": trang Nhiệm vụ (`/nhiem-vu` chuyển sang `/tien-do`), API nhiệm vụ và
  thưởng huy hiệu, thưởng mời bạn. Huy hiệu và liên kết mời giữ; lượt mời thành công vẫn được đếm.
- Xoá dùng thử khi đăng ký, tự cấp VIP theo danh sách email, job hạ gói hết hạn.
- `/admin`: xoá cấp gói tay, danh sách VIP, thưởng huy hiệu, hạn mức theo gói và khuyến mãi (giữ cầu dao AI
  và bảng xếp hạng), cột gói và thống kê theo gói.
- Bỏ nhánh "còn x/y lượt" ở trang Tiến độ và hợp đồng hạn mức theo gói trong `/api/app-settings`.

## Giữ lại

- Đường thanh toán: webhook SePay, đối soát và khớp đơn tay, lịch sử và huỷ đơn, `grantPlanDays`, kiểu `Plan`.
- Cột và bảng CSDL (không migration); xuất và xoá dữ liệu cá nhân.
- Huy hiệu "Người tiên phong" (chỉ ghi nhận), bảng "Bật tắt tính năng".

## Chưa làm

- Dọn cột, bảng gói trong CSDL: thao tác không đảo ngược, cần chủ dự án quyết.
