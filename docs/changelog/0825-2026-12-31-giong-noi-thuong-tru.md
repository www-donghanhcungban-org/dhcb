# 0825 — 2026-12-31 — Dịch vụ giọng nói giữ mô hình thường trú

- `recognize` và `speak` nạp mô hình một lần. Nhận dạng câu ngắn từ 0,45 xuống 0,12 giây, bốn lượt cùng lúc từ 2,37
  xuống 1,06 giây (đo trên VPS, câu tổng hợp). Số chi tiết ở `services/voice/README.md`.
- Đọc văn bản chạy 1 luồng để chừa lõi cho nhận dạng.
- Đánh đổi: thường trú khoảng 300 MB RAM.
- Đã cài lên VPS ngày 31/12/2026, `check.py` đạt. Lùi: chép lại thư mục `dhcb-voice.bak-20261231` rồi khởi động
  lại dịch vụ.
