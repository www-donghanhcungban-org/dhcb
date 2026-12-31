# 0824 — 2026-12-31 — Đưa dịch vụ giọng nói tại VPS vào repo và nối vào ứng dụng

- Mã đang chạy trên VPS chính (TinyASR và DongLao) nay ở `services/voice/`.
- `/api/stt` thử nhận dạng tại máy với WAV 16 kHz của luồng đàm thoại, `/api/tts` đọc tại máy khi nhà cung cấp lỗi.
- **Mặc định tắt**, chưa bật trên production.
- Quyết định: chủ dự án giao nối vào ứng dụng, là ngoại lệ hẹp so với dòng "đóng băng mở rộng phạm vi".
- Lùi: đặt hai cờ về `0`, hoặc revert PR.
- Đặc tả: [nối giọng nói tại máy chủ](../specs/2026-12-31-voice-local-noi-may-chu.md).
