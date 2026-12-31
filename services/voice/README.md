# Dịch vụ giọng nói tại VPS (TinyASR và DongLao)

Chạy dưới tài khoản vận hành bằng systemd cấp người dùng, chỉ nghe Unix socket
`/run/user/1000/dhcb-voice.sock` (không mở cổng mạng). Thư mục cài: `/home/opc/dhcb-voice`.

| Đường dẫn                 | Vào                                       | Ra      |
| ------------------------- | ----------------------------------------- | ------- |
| `GET /health`             |                                           | `ok`    |
| `POST /stt/vi`, `/stt/en` | PCM 16-bit LE mono 16 kHz, tối đa 30 giây | văn bản |
| `POST /tts/vi`, `/tts/en` | văn bản UTF-8, tối đa 200 ký tự           | WAV     |

## Trong thư mục này và ngoài git

Git giữ `worker.py`, `check.py`, `recognize.rs`, `speak.rs`, hai tệp systemd, `Cargo.lock.tts`, nguồn gốc
(`SOURCES`), giấy phép và `SHA256SUMS`. Nhị phân `recognize`, `speak` và các mô hình (khoảng 238 MB) không
vào git, lấy theo `SOURCES` rồi đối chiếu `SHA256SUMS`.

**Chưa có script dựng lại tự động.** Đặt `recognize.rs` vào `examples/` của kho tinyasr và `speak.rs` vào
`rust/examples/` của kho donglao-tts (đúng commit trong `SOURCES`), rồi `cargo build --release --target
aarch64-unknown-linux-musl --example <tên>` bằng Rust 1.101.0.

## Giữ mô hình thường trú

`worker.py` mở `recognize` và `speak` một lần, gửi yêu cầu qua stdin, khởi động lại khi tiến trình hỏng hoặc
quá giờ. Đo trên VPS ngày 31/12/2026, câu tổng hợp, trung vị:

| Phép đo                         | Mở mỗi lượt | Thường trú |
| ------------------------------- | ----------- | ---------- |
| Nhận dạng câu 1 giây (vi)       | 0,45 s      | 0,12 s     |
| Nhận dạng câu 6 giây (vi)       | 0,81 s      | 0,47 s     |
| Đọc câu 13 ký tự (vi)           | 0,95 s      | 0,61 s     |
| 4 lượt nhận dạng cùng lúc, tổng | 2,37 s      | 1,06 s     |

Bảng đo khi đọc dùng 2 luồng. Bản hiện tại đọc 1 luồng: câu 107 ký tự mất 3,07 s, và một lượt nhận dạng
chen vào lúc đang đọc mất 1,01 s. Bộ nhớ thường trú khoảng 300 MB. Chữ nhận dạng giống hệt bản cũ trên bộ
câu thử.

**VPS đã chạy bản thường trú** từ ngày 31/12/2026. Sau khi cài, `check.py` đạt: nhận dạng 0,15 s (vi) và
0,08 s (en), đọc 1,46 s và 0,84 s. Bản cũ còn ở `/home/opc/dhcb-voice.bak-20261231`.

## Vận hành

```bash
systemctl --user enable --now dhcb-voice.socket
```

```bash
python3 -I -B /home/opc/dhcb-voice/check.py
```

```bash
systemctl --user disable --now dhcb-voice.socket && systemctl --user stop dhcb-voice.service
```

`CPUAffinity=2 3` chỉ ghim dịch vụ này vào hai lõi, không dành riêng: ứng dụng vẫn dùng được hai lõi đó.

## Bật trong ứng dụng

Mặc định tắt. Thêm vào `.env` trên VPS rồi khởi động lại PM2:

```bash
VOICE_LOCAL_SOCKET=/run/user/1000/dhcb-voice.sock
VOICE_LOCAL_STT=1
VOICE_LOCAL_TTS=1
```
