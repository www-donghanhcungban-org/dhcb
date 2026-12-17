# 0762 · Tự động dọn dữ liệu bốn môn đã gỡ ở cuối deploy

Ngày 17/12/2026 · PR chờ số · tiếp nối [0761](0761-2026-12-17-go-bon-mon-s4-s5.md) ·
[runbook](../ops/go-bon-mon-s5-runbook.md)

Chủ dự án yêu cầu: _"cho chạy auto khi deploy xong đi"_. Đây là lệnh rõ ràng cho phần xoá dữ liệu
máy chủ mà 0761 để người vận hành tự chạy, nên nối công cụ S5 vào `scripts/deploy.sh`.

## Đã làm

- `scripts/deploy.sh`: sau PM2 reload chạy `npm run retire:subjects -- --auto`. Lỗi chỉ cảnh
  báo (app đã chạy), không làm hỏng deploy. Tắt tạm bằng `SKIP_RETIRE_SUBJECTS=1`.
- Chế độ `--auto` (`scripts/retire-subjects-data.ts`): đếm trước; **không có gì để dọn thì thoát,
  không dump, không ghi**. Còn thì `pg_dump -Fc` đúng sáu bảng sắp sửa, kiểm `pg_restore --list` đủ
  sáu bảng, rồi mới dọn.
- `scripts/lib/retireBackup.ts` (mới): không dùng shell, mật khẩu qua biến `PG*` (không lên argv),
  thư mục 0700, file 0600, không tự xoá.
- Các bảo vệ cũ vẫn nguyên: chỉ khớp mã môn đã xác minh, khoá `stem:` lạ giữ nguyên, người được mời
  đang chờ thưởng giữ nguyên dữ liệu, theo lô, chạy lại an toàn.

## Bằng chứng

- `retire-backup.test.ts` (4 ca thuần). Cổng `deploy-safety`, `node-runtime-policy` vẫn đạt.
- Chạy `--auto` thật trên PostgreSQL 16 dùng một lần (pg_dump/pg_restore chạy qua lớp bọc vào
  container, vì máy dev không có): DB trống → bỏ qua, không tạo dump; có dữ liệu giả → dump 0600,
  dòng bốn môn có trong dump, dọn xong mọi mục về 0; không có `pg_dump` → thoát mã 1 **và dữ liệu
  còn nguyên**.

## Rủi ro và điều cần biết

- Lần deploy kế tiếp **xoá dữ liệu bốn môn của người dùng thật** (không đảo ngược trên DB sống;
  phục hồi chỉ từ file dump). Muốn hoãn: `SKIP_RETIRE_SUBJECTS=1 bash scripts/deploy.sh`.
- Máy chủ cần `pg_dump`/`pg_restore` trên `PATH` của người chạy deploy và quyền ghi `~`; thiếu thì
  deploy xong nhưng dọn bị bỏ qua kèm cảnh báo. Chưa chạy trên VPS thật.
- Dump chứa dữ liệu cá nhân: nhớ xoá sau thời hạn giữ. Chưa kiểm chứng: thiết bị không mở lại app,
  origin `hoc-tap.` cũ, bản sao ngoài hệ thống.
