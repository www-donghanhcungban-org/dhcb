# Đặc tả: Mã hoá bản sao cơ sở dữ liệu trước khi đưa lên R2

**Trạng thái:** Approved for implementation (chủ dự án duyệt quyết định 1–6 ngày 2026-12-25). Quyết định 7 và 8
là bổ sung cùng ngày, **chờ chủ dự án duyệt khi merge**.

## Bối cảnh

Bản sao `.env` và cấu hình hệ thống đã được mã hoá trước khi đưa lên R2, còn bản sao cơ sở dữ liệu thì
chưa. Quyền riêng tư của bucket là lớp bảo vệ duy nhất của dữ liệu người dùng trong bản sao đó.

## Quyết định

1. Dùng lại `ENV_BACKUP_PASSPHRASE`, không thêm khoá mới.
2. Có passphrase: chỉ đưa lên bản mã hoá `<tên>.sql.gz.enc` (AES-256-GCM, khoá suy ra bằng scrypt).
3. Thiếu passphrase: vẫn sao lưu như trước và in cảnh báo, để lần triển khai này không làm mất sao lưu hằng
   đêm. Cờ `--require-encryption` đổi cảnh báo thành lỗi, dùng sau khi cron đã sửa.
4. Khôi phục đọc được cả bản cũ lẫn bản mã hoá. Tệp phải giải mã và xác thực xong mới tới bước xoá database.
5. Không tự xoá bản rõ còn hạn trên R2. Chủ dự án xoá tay sau khi khôi phục thử thành công.
6. Mất passphrase là mất mọi bản sao đã mã hoá, nên phải cất một bản ngoài máy chủ.
7. _(Bổ sung, chờ duyệt.)_ Dump cục bộ mới nhất (theo giờ sửa tệp) quá `BACKUP_MAX_AGE_HOURS`, mặc định 36 giờ: vẫn đưa hết dump
   lành lên, rồi thoát mã 1, nêu tên và tuổi, không dọn bản hết hạn trên R2.
8. _(Bổ sung, chờ duyệt.)_ `--restore-into` không tự chọn khi bản đưa lên sau cùng không có ngày trong tên mà bản khác có.

## ② Điểm chạm

| Việc | Đường dẫn                        | Ghi chú                                  |
| ---- | -------------------------------- | ---------------------------------------- |
| Thêm | `scripts/lib/backupCrypto.ts`    | mã hoá và giải mã theo luồng             |
| Sửa  | `scripts/backup-pg-to-r2.ts`     | đưa bản mã hoá lên, dọn hạn cả hai loại  |
| Sửa  | `scripts/restore-pg-from-r2.ts`  | nhận loại tệp, kiểm trước khi đụng CSDL  |
| Sửa  | `scripts/restore-all-from-r2.ts` | chuyển tiếp `--key`                      |
| Sửa  | `scripts/pm2-reload.sh`          | không trao passphrase cho tiến trình app |

## Nghiệm thu

- Có passphrase thì không byte nào của dump rõ rời máy chủ.
- Sai passphrase, tệp cụt hay bị sửa: dừng khi database còn nguyên, không để lại tệp rõ.
- Bản sao tạo trước thay đổi này vẫn khôi phục được.
- Một dump hỏng không chặn các dump lành trong cùng lượt.
- `pg_dump` hỏng nhiều đêm liền thì `backup:r2` không báo thành công.

## Lùi

Mã cũ không đọc được `.enc`. Trước khi lùi, giải mã các bản cần giữ bằng `restore:r2 -- --download`. Mã cũ
cũng bỏ qua cờ `--require-encryption` và đưa bản rõ lên, nên tắt dòng cron `backup:r2` trước khi lùi.
Chi tiết và bằng chứng: `docs/changelog/0776-2026-12-25-ma-hoa-sao-luu-csdl.md`.
