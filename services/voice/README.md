# Dịch vụ giọng nói tại VPS (TinyASR và DongLao)

Chạy dưới tài khoản vận hành bằng systemd cấp người dùng, chỉ nghe Unix socket
`/run/user/1000/dhcb-voice.sock` (không mở cổng mạng). Thư mục cài: `/home/opc/dhcb-voice`.

| Đường dẫn                 | Vào                                       | Ra      |
| ------------------------- | ----------------------------------------- | ------- |
| `GET /health`             |                                           | `ok`    |
| `POST /stt/vi`, `/stt/en` | PCM 16-bit LE mono 16 kHz, tối đa 30 giây | văn bản |
| `POST /tts/vi`, `/tts/en` | văn bản UTF-8, tối đa 200 ký tự           | WAV     |

## Trong thư mục này và ngoài git

Git giữ `worker.py`, `check.py`, `recognize.rs`, hai tệp systemd, `Cargo.lock.tts`, nguồn gốc (`SOURCES`),
giấy phép và `SHA256SUMS`. Nhị phân `recognize`, `dtts` và các mô hình (khoảng 238 MB) không vào git, lấy
theo `SOURCES` rồi đối chiếu `SHA256SUMS`.

**Chưa có script dựng lại tự động.** Bản đang chạy được dựng tay ngày 31/12/2026: `recognize.rs` là ví dụ
(`examples/`) trong kho tinyasr ở commit ghi trong `SOURCES`, `dtts` dựng từ kho donglao-tts, cả hai cho
`aarch64-unknown-linux-musl` bằng Rust 1.101.0.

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
