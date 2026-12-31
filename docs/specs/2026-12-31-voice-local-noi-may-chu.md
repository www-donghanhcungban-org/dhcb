# Nối dịch vụ giọng nói tại VPS vào `/api/stt` và `/api/tts`

**Trạng thái:** Đã thay bằng [X-STT-TTS](2026-12-31-x-stt-tts.md) · 31/12/2026

Chủ dự án giao trực tiếp trong phiên làm việc ngày 31/12/2026: "đưa mã dhcb-voice vào repo rồi nối vào ứng dụng".
Phạm vi duyệt là mã nguồn với cờ mặc định tắt. Bật cờ trên production là quyết định riêng.

Đây là lát hẹp của [kế hoạch TinyASR và DongLao](2026-12-31-voice-local-tinyasr-donglao.md). Ưu tiên chạy
trên thiết bị trong kế hoạch đó giữ nguyên.

## Phạm vi

- Lưu mã của dịch vụ đang chạy trên VPS vào `services/voice/`. Không đưa tệp nhị phân và mô hình vào git.
- `/api/stt`: âm thanh WAV PCM 16-bit mono 16 kHz, tối đa 30 giây (luồng đàm thoại) được nhận dạng tại máy
  trước. Định dạng khác (webm, mp4) đi thẳng nhà cung cấp như cũ.
- `/api/tts`: chỉ khi nhà cung cấp lỗi và văn bản không quá 200 ký tự thì đọc tại máy.
- Ngoài phạm vi: chạy trên thiết bị, đổi giọng chính, thay đổi hạn mức, đổi định dạng ghi âm ở trình duyệt.

## Quy tắc

1. Mặc định tắt. Bật bằng `VOICE_LOCAL_SOCKET` và `VOICE_LOCAL_STT=1` hoặc `VOICE_LOCAL_TTS=1`.
2. Mọi lỗi, quá giờ, đang bận hoặc kết quả rỗng đều quay về đường cũ.
3. Xác thực, giới hạn tần suất và đếm lượt không đổi, vẫn chạy trước khi gọi dịch vụ.
4. Âm thanh dự phòng không ghi vào `tts_cache` và không lưu trên thiết bị, để lần sau dùng lại giọng chính.
5. Mỗi tiến trình PM2 gửi tối đa một lượt một lúc.

## Nghiệm thu

| Mã  | Điều kiện                                       | Bằng chứng                          |
| --- | ----------------------------------------------- | ----------------------------------- |
| AC1 | Cờ tắt: không mở kết nối, hành vi như cũ        | `voiceLocal.test.ts`, test sẵn có   |
| AC2 | Lỗi hoặc bận: dùng nhà cung cấp                 | `voiceLocal.test.ts`, `stt.test.ts` |
| AC3 | Giọng dự phòng không vào kho đệm máy chủ và máy | `tts.test.ts` (gói và ứng dụng)     |

## Chưa đo, phải đo trước khi bật

Độ chính xác TinyASR so với Whisper trên giọng người học thật, chất lượng giọng DongLao, thời gian phản hồi
khi nhiều người dùng cùng lúc.

## Lùi lại

Đặt `VOICE_LOCAL_STT=0` và `VOICE_LOCAL_TTS=0` rồi khởi động lại PM2. Dừng dịch vụ theo `services/voice/README.md`.
