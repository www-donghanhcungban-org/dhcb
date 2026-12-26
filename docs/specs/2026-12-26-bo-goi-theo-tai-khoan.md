# Bỏ gói free/VIP, quyền theo tài khoản

**Trạng thái:** Approved for implementation. Chủ dự án yêu cầu trong phiên ngày 2026-12-26: "xóa vip và xóa
free, mặc định xài không giới hạn", "những cái liên quan đến quyền gói thì bỏ hết theo tài khoản"; chọn:
khách vẫn giới hạn, giọng Studio và ElevenLabs tắt cho tất cả. Thay mục ② 1–2 và 7 của
`docs/specs/2026-12-26-mien-phi-va-dong-gop.md`.

## ① Phạm vi

- Chỉ còn hai loại người dùng: **có tài khoản** (dùng đầy đủ, không giới hạn lượt AI) và **khách** (hạn mức
  thử như hiện nay).
- Không nơi nào khoá, giới hạn, hiển thị hay thưởng theo gói.

KHÔNG làm: xoá cột, bảng, dữ liệu gói và thanh toán; tự động hoàn tiền; đổi hạn mức khách.

## ② Quyết định

1. Máy chủ vẫn ghi lượt dùng vào `daily_usage` để theo dõi chi phí. Cầu dao AI và giới hạn tần suất giữ
   nguyên, vẫn từ chối khi không xác minh được.
2. Mọi người dùng chung một bộ giọng: bộ đã tạo sẵn và giọng đọc truyện.
3. Đơn chuyển khoản tạo trước đây vẫn được webhook ghi nhận.
4. Chia hai lát: lát 1 đổi hành vi và giao diện người học; lát 2 xoá mã chết (thưởng ngày VIP, dùng thử,
   cấp gói và danh sách VIP ở `/admin`, kiểu `Plan`).

## ③ Tiêu chí chấp nhận

- **AC-1** Tài khoản bất kỳ gọi AI quá 30 lượt một ngày vẫn được phục vụ; lượt vẫn được đếm.
- **AC-2** Cầu dao AI bật thì tài khoản vẫn bị chặn.
- **AC-3** Khách vẫn bị chặn theo hạn mức thử.
- **AC-4** Không tài khoản nào khiến máy chủ tổng hợp giọng Studio hay ElevenLabs.
- **AC-5** Người học không còn thấy chữ VIP, Free, gói hay số lượt còn lại.

- **AC-6** Không còn nơi nào cấp ngày VIP, dùng thử hay hạn mức theo gói; đường thanh toán cũ vẫn chạy.

Lát 2 giữ: `grantPlanDays` và kiểu `Plan` (đơn cũ), cột/bảng CSDL, huy hiệu, liên kết mời.

## ④ Rủi ro và đường lùi

- Chi phí AI không còn trần theo tài khoản; một người có thể dùng rất nhiều. Theo dõi ở `/admin`, chặn khẩn
  bằng cầu dao.
- Người đã trả tiền cho VIP không còn quyền lợi riêng và mất giọng Studio, ElevenLabs.
- Đường lùi: hoàn nguyên PR; dữ liệu gói còn nguyên.
