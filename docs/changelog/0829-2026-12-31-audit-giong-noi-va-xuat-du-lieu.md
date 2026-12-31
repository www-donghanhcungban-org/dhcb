# 0829 — 2026-12-31 — Kiểm tra phản hồi giọng nói và ngày xuất dữ liệu

- Trình duyệt và máy chủ dùng chung ngày Việt Nam khi đặt tên tệp xuất tài khoản. Trước đây, từ 0 giờ đến trước 7 giờ sáng tên tệp ghi ngày hôm qua. Tên máy chủ gửi vẫn được ưu tiên.
- Khi tắt nhận dạng bằng X-STT-TTS, bỏ qua bước sao chép bản ghi vào Blob. Khi bật, giới hạn phản hồi nhận dạng ở 64 KiB và âm thanh ở 8 MiB, kể cả khi thiếu Content-Length.
- Kiểm tra dấu RIFF/WAVE và độ dài khai báo trước khi dùng âm thanh. Đóng luồng trả lỗi hoặc quá giới hạn và thử máy kế tiếp trong thời hạn chung. Giữ nguyên cờ bật dịch vụ và cách tính lượt.
- Kiểm thử thời điểm giao thừa, tệp cụt, dữ liệu sai định dạng và luồng vượt ngưỡng. Không đổi lược đồ hoặc dữ liệu đang lưu.
