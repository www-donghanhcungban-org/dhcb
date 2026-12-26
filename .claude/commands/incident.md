---
description: Xử lý sự cố production (incident response) — giảm thiệt hại trước, tìm nguyên nhân sau; kết bằng post-mortem cho sự cố nghiêm trọng
---

**Xử lý sự cố production.** Đọc kỹ `docs/ke-hoach-khoi-phuc-su-co-server.md` và **làm theo đúng** (chẩn đoán → kịch bản →
restore → post-mortem). **Giảm thiệt hại TRƯỚC, tìm nguyên nhân SAU.**

> Khác `docs/DEPLOY.md` và `docs/rollback-runbook.md`: dùng khi có sự cố thật. Đụng production/dữ liệu thật → **phải dừng hỏi**
> (CLAUDE.md mục 12); cân nhắc khôi phục trước khi chạy, xác nhận trước bước không hoàn tác (restore R2, xoay khoá/mật khẩu).

## Trình tự

1. **Ghi nhận + SEV:** giờ bắt đầu (UTC), triệu chứng, nguồn cảnh báo; SEV1/2/3 theo Phần 1b (phân vân chọn cao). Sự cố bảo mật:
   KHÔNG mở issue công khai.
2. **Chẩn đoán nhanh:** PM2 (`pm2 status`/`pm2 logs`), Nginx, Postgres, Redis, đĩa.
3. **Mitigate:** theo kịch bản: restart PM2, rollback (`docs/rollback-runbook.md`), restore backup (DB/.env/Nginx+crontab+PM2,
   đã kiểm chứng, xem PROGRESS.md). Xác nhận người dùng trước khi động dữ liệu thật.
4. **Liên lạc** nếu người dùng thật bị ảnh hưởng và sự cố kéo dài (banner/status).
5. **Khắc phục triệt để:** nhánh `fix/...`, đủ cổng (mục 8–9), deploy theo `docs/deploy-vps-ubuntu.md`.
6. **Đóng:** health `/api/health` + luồng chính; ghi giờ kết thúc.
7. **Post-mortem (bắt buộc SEV1/2):** `docs/ops/postmortem/YYYY-MM-DD-<slug>.md` theo `docs/ops/postmortem/README.md` (dòng thời gian
   UTC + giờ VN có bằng chứng, 5 Whys, hàng rào mới); thêm dòng vào `PROGRESS.md` mục "Sự cố hạ tầng đã xử lý". Blameless.

## Bất biến

- Một người điều phối, kể cả một mình.
- Ghi mọi thay đổi lúc chữa cháy (lệnh, giờ).
- Mỗi sự cố để lại ít nhất một hàng rào mới (test/cảnh báo Sentry/`TRAPS.md`).

Bắt đầu: hỏi nhanh triệu chứng + nguồn cảnh báo, rồi Bước 1.
