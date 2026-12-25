# 0782 · Máy chủ tự gửi thư cho chủ dự án khi AI hoặc sao lưu có sự cố

Ngày 25/12/2026 · đặc tả `docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md` (chờ chủ dự án duyệt) · số
`0779`–`0781` dành cho nhánh khác

AI chính bị từ chối khoảng 8 ngày mà không ai biết: ứng dụng lặng lẽ chạy AI dự phòng. Mục "Trạng thái tính năng"
có sẵn chỉ ghi vào CSDL và nhật ký, không gửi cho ai, và chỉ chạy khi có người bấm hoặc cron trên máy chủ gọi vào.

## Đã làm

- **Máy chủ tự kiểm mỗi 5 phút**, không cần cron. Báo bốn loại sự cố: AI chính bị từ chối (khoá, quyền, số dư) hoặc
  lỗi nhiều kéo dài; mọi AI hỏng; vượt `AI_DAILY_BUDGET_USD`; bản sao lưu trên R2 quá 36 giờ, không có, hoặc không
  kiểm được.
- **Thư:** một khi bắt đầu, nhắc tối đa mỗi 24 giờ, một khi hồi phục. Gửi hỏng thì thử lại, giãn dần.
- **Kết quả lượt gọi AI thật** được đếm ở chính hàm gọi Claude, Groq, Gemini nên mọi tính năng đều tính, và cộng
  dồn vào CSDL. Nhờ vậy thấy được lỗi hết số dư mà lời gọi kiểm miễn phí không thấy.
- **Migration `0101_ops_alerts.sql`:** ba bảng mới, không có dữ liệu người dùng.
- **`/admin-s`** hiện sự cố đang mở, việc cần làm, lần kiểm cuối, và cảnh báo khi bộ tự kiểm dừng hoặc chưa gửi được thư.
- **`npm run alert:test`** gửi một thư kiểm tới người nhận.

## Quyết định

- Khoá và trạng thái đặt trong PostgreSQL, giành lượt theo hạn thời gian thay vì giữ khoá phiên: không chiếm kết nối
  lúc chờ máy chủ thư, tiến trình chết thì tiến trình khác làm tiếp.
- Không có dữ liệu mới thì giữ nguyên sự cố. Im lặng không phải là hồi phục.
- Có thể trùng một thư nếu tiến trình chết ngay sau khi gửi; chọn trùng thay vì mất.

## Triển khai và đường lùi

Migration chỉ thêm bảng. Lùi mã là đủ. Bật và thử: mục "Cảnh báo sự cố qua thư" trong `docs/deploy-vps-ubuntu.md`.

## Còn treo

- Cả máy chủ, PostgreSQL hoặc đường gửi thư chết thì không có thư, vì bộ kiểm nằm trong ứng dụng.
- `.env.example` chưa có dòng `OPS_ALERT_EMAIL`; biến này tuỳ chọn, bỏ trống thì gửi tới email admin.

## Kiểm chứng

- PostgreSQL 17.10 thật ở máy (CI chạy bản 16): `opsAlerts.integration.test.ts` 13/13, gồm bốn lượt chạy cùng lúc
  lặp 20 lần chỉ một thư, gửi chậm quá hạn không trùng, tiến trình chết giữa chừng. `check:sql` exit 0. Áp migration
  hai lần không lỗi.
- Phá thử 14 chốt: cả 14 làm test đỏ.
- Hai tiến trình máy chủ đã build chạy cùng lúc với PostgreSQL thật và máy thư giả ở máy: đúng một thư.
- `e2e/admin-ops-alerts.spec.ts` hai theme, 1440px và 390px, kèm kiểm axe; đã xem ảnh chụp.
