# 0785 · Khoá kênh thoại trực tiếp Gemini Live

Ngày 25/12/2026 · nối tiếp bảng kiểm kê điểm gọi AI (`0781`) · chủ dự án duyệt ngày 25/12/2026

Kênh này chưa màn nào dùng, chưa chạy thử với khoá thật, và chưa có lớp nhận biết khủng hoảng: âm thanh đi thẳng tới
nhà cung cấp nên máy chủ không có chữ để kiểm.

## Đã làm

- Máy chủ không còn nối hai đường vào `/api/gemini-live` và `/ws/gemini-live`; cả hai trả 404.
- Đường WebSocket được từ chối rõ ràng thay vì để kết nối treo (`apps/server/src/closedLiveVoice.ts`).
- Mã xử lý, test và lệnh `npm run smoke:gemini-live` giữ nguyên để sau này mở lại.
- Test canh không ai vô tình nối lại (`apps/server/src/closedLiveVoice.test.ts`).

Luyện nói không dùng kênh này nên không đổi.

## Điều kiện mở lại

1. Có lớp an toàn cho lời nói.
2. Có màn hình dùng kênh.
3. Đã chạy thử với khoá thật.
