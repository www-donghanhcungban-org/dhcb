# 0776 — 2026-12-25 — Mã hoá bản sao cơ sở dữ liệu trước khi đưa lên R2

## Vấn đề

`backup:env` và `backup:system` đã mã hoá trước khi đưa lên R2, còn `backup:r2` đưa dump PostgreSQL ở dạng
rõ. Lớp bảo vệ duy nhất của bản sao chứa dữ liệu người dùng là quyền riêng tư của bucket.

## Đã làm

- `scripts/lib/backupCrypto.ts` (mới): mã hoá/giải mã AES-256-GCM **theo luồng**. Đầu tệp có magic, phiên
  bản, salt scrypt và iv, cả bốn nằm trong AAD; auth tag ở cuối. Salt và iv ngẫu nhiên cho từng tệp.
- `backup:r2`: có `ENV_BACKUP_PASSPHRASE` thì chỉ đưa lên `<tên>.sql.gz.enc`. Cờ mới `--require-encryption`:
  thiếu passphrase thì thoát mã 1. Dọn hạn nhận cả hai loại, giữ nguyên các chốt an toàn cũ. Tệp nguồn đổi
  kích thước giữa chừng thì huỷ request và báo lỗi, không treo.
- `restore:r2`: nhận loại tệp bằng byte đầu. Bản mã hoá được giải mã vào thư mục tạm riêng tư, xác thực,
  `gunzip -t`, rồi mới `DROP`. `--download` tự giải mã khi có passphrase; thiếu thì giữ `.enc` và in cách làm.
  `--download --from-file` giải mã tệp có sẵn.
- Dump được kiểm rồi đưa lên từng tệp, theo giờ tạo. Một dump hỏng không còn chặn dump lành; cuối lượt vẫn
  thoát mã 1, nêu tên tệp hỏng và không dọn hạn. Mục không đọc được thông tin (liên kết hỏng, tệp vừa bị
  dọn) được xử lý như dump hỏng. R2 lỗi thì dừng cả lượt để giữ thứ tự mới/cũ.
- `restore:r2` không có `--key`: khi tên bản khác mang ngày mới hơn bản đưa lên sau cùng thì
  `--restore-into` từ chối, `--download` cảnh báo. `restore:all` nhận thêm `--key`.
- `gunzip -t` chạy bất đồng bộ: tín hiệu dừng trong lúc kiểm nay có tác dụng trước bước `DROP`.
- `--download --out <thư mục có sẵn>` lưu vào trong thư mục đó thay vì lỗi sau khi đã tải xong.
- Tài liệu vận hành: dòng cron mới, cách chuyển đổi, cách xoá bản rõ cũ, cảnh báo mất/đổi passphrase.
  Sửa luôn runbook nêu cờ `--latest` không tồn tại.
- Passphrase không đi vào app: mọi runbook chỉ nạp nó trong cặp ngoặc `( … )`, và `scripts/pm2-reload.sh` bỏ
  biến này trước lệnh `pm2` đầu tiên (PM2 chép môi trường của shell vào app và `~/.pm2/dump.pm2`).
- Mẫu cron `pg_dump` hằng đêm (ba tài liệu): `pipefail`, ghi `.part`, `gzip -t`, đổi tên rồi mới dọn. Mẫu cũ
  nuốt lỗi của `pg_dump`, để lại dump rỗng và vẫn xoá bản cũ. Bỏ `BACKUP_DIR` sai trong mẫu cron `backup:r2`.

## Quyết định

- **Dùng lại `ENV_BACKUP_PASSPHRASE`**, không thêm khoá: `restore:all` vốn đã bắt buộc biến này.
- **Thiếu passphrase thì cảnh báo, không dừng.** Cron trên máy chủ có thể chưa truyền biến; dừng ngay ở lần
  triển khai này sẽ âm thầm làm mất sao lưu hằng đêm. Cron đã sửa thì thêm `--require-encryption`.
- **Không tự xoá bản rõ còn hạn**: chủ dự án xoá tay sau khi khôi phục thử thành công, hoặc để tự hết hạn.
- **Đổi hành vi:** tệp mà `--restore-into` tự tải nay luôn bị xoá, kể cả khi restore lỗi (0747 từng giữ lại),
  vì đó có thể là dữ liệu rõ. Muốn khỏi tải lại thì `--download` trước rồi dùng `--from-file`.

## Việc của chủ dự án trên máy chủ

⚠️ **Trước khi triển khai:** máy chủ đã `export` passphrase thì mã hoá bật ngay đêm đầu tiên. Kiểm trước rằng
bản cất ngoài máy chủ đúng là chuỗi máy chủ đang dùng: chạy khối dưới với chuỗi đó, lệnh phải giải mã được
(xong thì xoá `.env.restored`). Passphrase có ký tự `$` mà không bọc nháy đơn thì shell đã cắt mất một phần.

```bash
(
  read -rsp 'Passphrase: ' ENV_BACKUP_PASSPHRASE; echo; export ENV_BACKUP_PASSPHRASE
  npm run restore:env
)
```

1. Cất passphrase **ngoài máy chủ**: mất nó là mất mọi bản sao đã mã hoá. Bản cũ cần passphrase cũ.
2. Thay dòng `pg_dump` trong crontab của `postgres` theo `docs/setup-postgresql-vps.md` mục 7, chạy tay một lần
   tới khi thấy `Dump xong: …`.
3. Sửa cron của `root` theo mục 7.2, chạy tay một lần, xem log có `✅ Hoàn tất`. **Mẫu cron cũ trong tài liệu
   không export biến**, nên `npm` không nhận được passphrase; mẫu mới dùng `set -a`. Máy dùng script gộp
   `/root/backup-all.sh` thì sửa ba chỗ nêu ở mục 7.6.
4. Khôi phục thử một bản `.enc` vào database tạm rồi mới xoá bản rõ cũ.

_Lùi:_ revert mã này thì `restore:r2` không còn đọc được `.enc`. **Trước khi** checkout bản cũ, giải mã các bản
cần giữ bằng `restore:r2 -- --download` (`docs/runbook-platform-v2-production-deployment.md` Phase 4).

## Bằng chứng

- Test mới: tròn vòng từ 0 byte tới 40 MB; sai passphrase, cụt, lật bit ở từng vùng; S3Client thật nói chuyện
  với máy chủ HTTP cục bộ để đối chiếu Content-Length và dò không có đoạn dump rõ nào được gửi; `psql` giả ghi
  lại lệnh để chứng minh database không bị đụng khi giải mã lỗi.
- Chạy đúng dòng cron `pg_dump` trong tài liệu bằng `sh` với `pg_dump` giả lành và giả lỗi; chạy
  `pm2-reload.sh` thật với `pm2` giả ở cả ba nhánh. Cả hai thành test, đỏ trên bản cũ. Dán từng khối hỏi
  passphrase vào bash tương tác: không dòng lệnh nào bị nuốt làm passphrase. **Chưa chạy** daemon PM2 thật.
- Phá thử 15 chỗ cốt lõi (đẩy bản rõ, bỏ AAD, bỏ dọn tệp tạm, vô hiệu cờ…): lượt nào test cũng đỏ.
- PostgreSQL 17.10 cô lập: sao lưu → mã hoá → khôi phục, dấu vân tay ba bảng (60.502 hàng) khớp; sai passphrase
  thì database đích còn nguyên. Máy thử không có `psql`/`pg_dump` nên hai công cụ này được thay bằng script gọi
  thư viện `pg`. **Chưa kiểm** với R2 thật và `pg_dump` thật.
