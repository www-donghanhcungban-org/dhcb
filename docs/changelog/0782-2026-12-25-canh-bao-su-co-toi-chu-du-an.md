# 0782 · Máy chủ tự gửi thư cho chủ dự án khi AI hoặc sao lưu có sự cố

Ngày 25/12/2026 · đặc tả `docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md` (chờ chủ dự án duyệt) · số
`0779`–`0781` dành cho nhánh khác

AI chính bị từ chối khoảng 8 ngày mà không ai biết: ứng dụng lặng lẽ chạy AI dự phòng. Mục "Trạng thái tính năng"
có sẵn chỉ ghi vào CSDL và nhật ký, không gửi cho ai, và chỉ chạy khi có người bấm hoặc cron trên máy chủ gọi vào.

## Đã làm

- **Máy chủ tự kiểm mỗi 5 phút**, không cần cron. Báo bốn loại sự cố: AI chính bị từ chối (khoá, quyền, số dư) hoặc
  lỗi nhiều kéo dài; mọi AI hỏng; vượt `AI_DAILY_BUDGET_USD`; bản sao lưu trên R2 quá 36 giờ, không có, hoặc không
  kiểm được.
- **Thư:** một khi bắt đầu, nhắc tối đa mỗi 24 giờ, một khi hồi phục. Gửi hỏng thì thử lại, giãn dần. Sự cố tái phát
  liên tục thì phải yên lâu hơn mới đóng (30 phút, 2, 8, rồi 24 giờ), để không thành bão thư.
- **Lưu lượng thấp vẫn thấy:** AI chính hỏng liền ≥ 5 lượt trải ≥ 30 phút là báo, dù mỗi buổi học cách nhau vài giờ.
  Xét riêng model nhanh, model thông minh và mục Ưu đãi, nên nhóm này chạy tốt không che nhóm kia hỏng.
- **Kết quả lượt gọi AI thật** được đếm ở chính hàm gọi, cho mọi lượt sinh văn bản của Claude (kể cả mục Ưu đãi chạy
  nền), Groq và Gemini, rồi cộng dồn vào CSDL. Nhờ vậy thấy được lỗi hết số dư mà lời gọi kiểm miễn phí không thấy.
  Không đếm giọng nói, embedding và nhận diện ảnh.
- **Migration `0101_ops_alerts.sql`:** ba bảng mới, không có dữ liệu người dùng.
- **`/admin-s`** hiện sự cố đang mở, việc cần làm, lần kiểm cuối, ghi rõ khi sự cố đã tốt lại mà đang chờ đủ yên, và cảnh báo khi bộ tự kiểm dừng hoặc chưa gửi được thư.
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

- PostgreSQL 17.10 thật ở máy (CI chạy bản 16): `opsAlerts.integration.test.ts` 21/21, gồm bốn lượt chạy cùng lúc
  lặp 20 lần chỉ một thư, gửi chậm quá hạn không trùng, tiến trình chết giữa chừng. `check:sql` exit 0. Áp migration
  hai lần không lỗi.
- Mô phỏng 8 ngày AI chính hỏng (buổi ngắn mỗi 90 phút; 4 lượt mỗi giờ; chỉ model thông minh hỏng): mỗi ca một thư
  bắt đầu trong tối đa 1,5 giờ và một thư nhắc mỗi ngày. Nguồn chập chờn chu kỳ 40 phút: 3 thư trong 24 giờ.
- Phá thử 33 chốt: cả 33 làm test đỏ.
- Hai tiến trình máy chủ đã build chạy cùng lúc với PostgreSQL thật và máy thư giả ở máy: đúng một thư; nhận lệnh dừng
  thì ghi nốt số đếm rồi thoát.
- `e2e/admin-ops-alerts.spec.ts` hai theme, 1440px và 390px, kèm kiểm axe; đã xem ảnh chụp.
