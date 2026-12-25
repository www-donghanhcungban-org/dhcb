# Cài PostgreSQL tự host trên VPS (Giai đoạn A)

> Việc TAY bạn cần tự chạy trên VPS (SSH vào `103.118.29.58`) — AI không có quyền
> SSH vào VPS production nên không tự chạy được các lệnh dưới đây. Xem bối cảnh đầy
> đủ ở `docs/migration-thoat-ly-supabase.md`.

## 1. Kiểm tra version PostgreSQL có sẵn trong kho Ubuntu 24.04

```bash
apt-cache policy postgresql
```

Ghi lại version hiển thị (đầu 2026 thường là PostgreSQL 16) — **dùng đúng bản kho
mặc định của Ubuntu**, không tự thêm kho ngoài (PGDG) trừ khi bản kho mặc định quá
cũ (< 14).

## 2. Cài đặt

```bash
sudo apt update
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql
```

## 3. Tạo database + user riêng cho app (không dùng superuser)

```bash
sudo -u postgres psql <<'SQL'
create user dhcb_app with password 'ĐẶT_MẬT_KHẨU_MẠNH_Ở_ĐÂY';
create database dhcb owner dhcb_app;
\c dhcb
grant all on schema public to dhcb_app;
SQL
```

> Đổi `ĐẶT_MẬT_KHẨU_MẠNH_Ở_ĐÂY` thành mật khẩu thật — **không dùng lại** mật khẩu
> nào khác đang có (Supabase, Gmail...). Lưu vào trình quản lý mật khẩu của bạn.

> ⚠️ **Bẫy thật đã gặp (2026-07-30):** `create database ... owner dhcb_app` chỉ đổi
> chủ **database**, KHÔNG tự đổi chủ **schema `public`** bên trong nó. Từ PostgreSQL 15
> trở đi, schema `public` không còn tự cấp quyền `CREATE` cho mọi role nữa — thiếu dòng
> `grant all on schema public to dhcb_app;` ở trên thì `npm run migrate:pg` (hoặc
> deploy tự động) sẽ báo lỗi `permission denied for schema public` (mã lỗi `42501`).
> Nếu đã lỡ tạo database mà quên bước này, chạy bù lại bất kỳ lúc nào:
>
> ```bash
> sudo -u postgres psql -d dhcb -c "grant all on schema public to dhcb_app;"
> ```

## 4. Cho phép kết nối từ localhost (mặc định Postgres đã bind 127.0.0.1, kiểm tra lại)

```bash
sudo -u postgres psql -c "show listen_addresses;"
# Kỳ vọng: localhost (mặc định) — KHÔNG cần đổi thành '*' vì app chạy CÙNG VPS,
# không cần Postgres nghe cổng ra ngoài internet (giảm bề mặt tấn công).
```

Nếu muốn chắc chắn, kiểm tra `pg_hba.conf` (thường ở `/etc/postgresql/<version>/main/pg_hba.conf`)
có dòng `local all all peer` hoặc `host all all 127.0.0.1/32 scram-sha-256` — đây là
mặc định của gói Ubuntu, thường không cần sửa gì.

## 5. Ghi vào `.env` trên VPS

Thêm dòng sau vào file `.env` tại `/var/www/dhcb/.env` (đường dẫn theo
`docs/deploy-vps-ubuntu.md`):

```
DATABASE_URL=postgresql://dhcb_app:ĐẶT_MẬT_KHẨU_MẠNH_Ở_ĐÂY@localhost:5432/dhcb
```

## 6. Áp schema

Từ thư mục app trên VPS:

```bash
cd /var/www/dhcb
npm run migrate:pg
```

Kỳ vọng thấy `[migrate:pg] ✅ schema.sql xong.` — nếu lỗi, dán nguyên văn để debug
tiếp (không tự đoán nguyên nhân).

## 7. Backup hàng ngày (BẮT BUỘC — Postgres tự host không có backup tự động như Supabase)

Thêm cron `pg_dump` — ví dụ dọn giữ 7 bản gần nhất, lưu ra thư mục riêng ngoài repo
(sẽ chuyển sang ghi lên Cloudflare R2 ở Giai đoạn D để không chiếm dung lượng VPS
lâu dài):

```bash
sudo -u postgres crontab -e
# Thêm dòng (chạy 3h sáng mỗi ngày):
0 3 * * * bash -c 'set -o pipefail; f=/var/backups/dhcb_$(date +\%Y\%m\%d).sql.gz; if pg_dump dhcb | gzip > "$f.part" && gzip -t "$f.part" && mv "$f.part" "$f"; then echo "Dump xong: $f"; find /var/backups -name "dhcb_*.sql.gz" -mtime +7 -delete; else echo "Dump LỖI: $f"; rm -f "$f.part"; exit 1; fi' >> /var/backups/pg-dump.log 2>&1
```

Dòng này ghi ra `.part`, kiểm gzip, đổi tên, rồi **mới** dọn bản cũ. `pg_dump` lỗi thì không có dump rỗng
mang tên bản lành và bản cũ còn nguyên. Mẫu cũ (`pg_dump … | gzip > ….sql.gz && find … -delete`) lấy mã
thoát của `gzip` nên lỗi của `pg_dump` bị nuốt: crontab còn dòng đó thì thay cả dòng. Giữ nguyên `bash -c`
(`sh` của cron không có `pipefail` ở mọi bản) và dấu `\%` (cron coi `%` trần là xuống dòng).

Lưu crontab xong thì chạy tay một lần, thấy `Dump xong: …` mới coi là đạt (trong shell, `\%` viết là `%`):

```bash
sudo -u postgres bash -c "cd /; $(sudo -u postgres crontab -l | grep '^0 3 .*pg_dump' | cut -d' ' -f6- | sed 's/\\%/%/g')"
sudo tail -n 3 /var/backups/pg-dump.log
```

> `/var/backups` cần tồn tại và ghi được bởi user `postgres`:
> `sudo mkdir -p /var/backups && sudo chown postgres:postgres /var/backups`.

### 7.1 Kiểm thử phục hồi (BẮT BUỘC — GĐ5 kế hoạch scale, xem PROGRESS.md)

Có backup KHÔNG có nghĩa là backup DÙNG ĐƯỢC — file có thể hỏng mà không ai biết cho tới lúc
thật sự cần khôi phục. Chạy `scripts/verify-pg-backup.sh` (restore vào database TẠM, kiểm tra
vài bảng cốt lõi có dữ liệu, rồi tự xoá database tạm — an toàn, không đụng dữ liệu thật):

```bash
bash scripts/verify-pg-backup.sh                              # tự tìm backup mới nhất
bash scripts/verify-pg-backup.sh /var/backups/dhcb_20260725.sql.gz  # chỉ định file
```

Nên thêm vào cron chạy **hàng tuần** (không cần hàng ngày — tốn tài nguyên hơn `pg_dump` vì
phải restore thật), ghi log ra file để xem lại khi cần:

```bash
sudo -u postgres crontab -e
# Thêm dòng (chạy 4h sáng Chủ nhật, sau giờ backup hàng ngày):
0 4 * * 0 bash /var/www/dhcb/scripts/verify-pg-backup.sh >> /var/log/pg-restore-test.log 2>&1
```

### 7.2 Đẩy backup lên Cloudflare R2 (BẮT BUỘC — backup không được nằm cùng ổ đĩa với DB gốc)

Cron `pg_dump` ở mục 7 chỉ ghi vào `/var/backups` **trên chính máy Postgres**. Ổ đĩa/VPS đó hỏng
→ mất CẢ database gốc LẪN toàn bộ backup cùng lúc — vi phạm nguyên tắc backup cơ bản (bản sao
phải nằm ở "vùng hỏng" khác với dữ liệu gốc). `scripts/backup-pg-to-r2.ts` đẩy các file `.sql.gz`
lên Cloudflare R2 (dùng lại tài khoản R2 đã có cho audio — xem `.env.example`), **bucket RIÊNG,
để PRIVATE** (khác hẳn bucket audio phải public-read).

```bash
# .env: thêm R2_BACKUP_BUCKET (bucket MỚI, KHÁC R2_BUCKET của audio), để PRIVATE trên
# Cloudflare Dashboard (KHÔNG bật Public access — file chứa toàn bộ dữ liệu người dùng).
# Nạp ENV_BACKUP_PASSPHRASE (mục 7.3) chỉ trong cặp ngoặc, không để nó ở lại shell đang ngồi:
(
  set -a; . /root/.dhcb-cron-env; set +a
  npm run backup:r2 -- --require-encryption --dry-run   # xem trước
  npm run backup:r2 -- --require-encryption             # chạy thật
)
```

⚠️ **Giữ nguyên cặp ngoặc.** Bỏ nó đi thì passphrase nằm lại trong shell, và lệnh `pm2` chạy sau đó chép
nó vào môi trường của app lẫn `~/.pm2/dump.pm2`. Đã lỡ thì gỡ theo `docs/deploy-vps-ubuntu.md` **Bước 2b**.

**Mã hoá.** Có `ENV_BACKUP_PASSPHRASE` (dùng chung với `backup:env`/`backup:system`), script mã hoá
AES-256-GCM theo luồng rồi chỉ đưa lên `<tên>.sql.gz.enc`; bản rõ không rời máy chủ.

- Thiếu passphrase thì script **vẫn đưa bản rõ lên** và in `CẢNH BÁO` vào log, để máy chủ chưa sửa
  cron không mất sao lưu. Cờ `--require-encryption` đổi việc đó thành lỗi (thoát mã 1, không đưa gì
  lên). Đặt cờ này vào cron ngay khi passphrase đã được truyền đúng.
- ⚠️ **Mất passphrase là mất mọi bản sao đã mã hoá**, không có cách nào mở lại. Cất nó **ngoài máy
  chủ** (password manager hoặc giấy cất riêng), không chỉ trong `/root/.dhcb-cron-env`.
- **Đổi passphrase** chỉ có tác dụng với bản tạo sau đó. Bản cũ vẫn cần passphrase cũ: giữ passphrase
  cũ kèm ngày đổi cho tới khi bản cuối cùng dùng nó hết hạn trên R2 (`BACKUP_KEEP_DAYS`). Script
  **không** mã hoá lại dump đã có trên R2; các bước đổi ở `docs/deploy-vps-ubuntu.md` **Bước 2b**.
- **Một dump hỏng không chặn dump lành**: dump lành vẫn được đưa lên, lệnh thoát mã 1, nêu tên file
  hỏng và chưa dọn bản hết hạn. Xoá hoặc tạo lại file đó rồi chạy lại.

Thêm vào cron, chạy NGAY SAU giờ `pg_dump` (mục 7) để backup mới nhất luôn được đẩy lên R2 kịp
thời. Dump chưa xong lúc 3h05 thì còn đuôi `.part`, đêm sau mới được đưa lên:

```bash
sudo crontab -e   # crontab của ROOT — user postgres không đọc được /root/.dhcb-cron-env
# 3h05 sáng — 5 phút sau pg_dump (0 3 * * *) để chắc chắn file đã ghi xong local trước khi upload:
5 3 * * * set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:r2 -- --require-encryption >> /var/log/pg-backup-r2.log 2>&1
```

`set -a` là bắt buộc, lý do ở `docs/deploy-vps-ubuntu.md` **Bước 2b**. Nếu crontab của `postgres` còn
dòng `backup:r2` cũ thì xoá dòng đó, kẻo mỗi đêm vẫn có một lượt chạy không passphrase. Sửa cron xong thì
chạy tay phần lệnh của dòng đó một lần rồi xem log có `✅ Hoàn tất`.

An toàn chạy lại nhiều lần — file đã có trên R2 (đúng kích thước) sẽ tự bỏ qua, nên nếu R2 lỗi
vài ngày, lần chạy kế tiếp tự bù các ngày còn thiếu. Mặc định giữ 30 ngày trên R2
(`BACKUP_KEEP_DAYS`), tự xoá bản cũ hơn (cả `.sql.gz` lẫn `.sql.gz.enc`), và chỉ xoá khi đã đối
chiếu được một bản mới trên R2.

#### Chuyển từ bản rõ sang bản mã hoá (làm một lần trên máy chủ đang chạy)

1. Chạy tay hai lệnh `backup:r2` ở trên. Lần đầu script đưa lại mọi dump còn trong `BACKUP_DIR` dưới
   dạng `.enc`, dump cũ trước. Nếu lượt này đứt giữa chừng thì chạy lại cho xong: "bản mới nhất" tính
   theo giờ đưa lên R2, nên lúc đứt nó có thể là một bản cũ. `restore:r2` sẽ đòi `--key` khi thấy
   tên bản khác mang ngày mới hơn.
2. `npm run restore:r2 -- --list` phải thấy `dhcb_<hôm nay>.sql.gz.enc`.
3. **Khôi phục thử bản mã hoá** vào database tạm theo `docs/kiem-thu-restore-into-staging.md`, dùng
   passphrase lấy từ nơi cất ngoài máy chủ (để kiểm luôn rằng bản cất đó đúng).
4. Sửa cron như trên, có `--require-encryption`. Sáng hôm sau xem log: có `.enc`, không có `CẢNH BÁO`.
5. Bản rõ cũ **không bị xoá ngay**: script giữ chúng tới khi quá `BACKUP_KEEP_DAYS`. Muốn xoá sớm thì
   chỉ làm **sau khi bước 3 thành công**: Cloudflare Dashboard → R2 → bucket sao lưu → thư mục
   `pg-backups/` → chọn các object kết thúc bằng `.sql.gz` (**không** chọn `.sql.gz.enc`) → Delete.

**Khôi phục:** `restore:r2` tự nhận loại file, xem `docs/ke-hoach-khoi-phuc-su-co-server.md` mục 3.9.

### 7.3 Backup file `.env` (BẮT BUỘC — `pg_dump` KHÔNG backup secret/API key)

`pg_dump` chỉ backup **database**. File `.env` (API key AI/TTS/STT/R2, `SEPAY_WEBHOOK_API_KEY`,
`SENTRY_DSN`...) không nằm trong database, nên nếu VPS hỏng, khôi phục xong database app vẫn
không chạy được vì thiếu `.env`. `scripts/backup-env-to-r2.ts` mã hoá `.env` (AES-256-GCM) rồi
đẩy lên **cùng bucket R2 private** ở mục 7.2, dùng chung `R2_BACKUP_BUCKET`.

⚠️ **Passphrase mã hoá (`ENV_BACKUP_PASSPHRASE`) TUYỆT ĐỐI KHÔNG được đặt trong chính `.env`** —
nếu mất `.env` thì passphrase cũng mất theo, backup mã hoá sẽ vô dụng. Chọn 1 passphrase mạnh,
lưu ở nơi khác (password manager, hoặc ghi tay cất riêng), dùng lại cho mọi lần backup/khôi phục.

```bash
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run backup:env -- --dry-run   # xem trước
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run backup:env                 # chạy thật
```

Thêm vào cron (chạy cùng giờ với `backup:r2`, nạp passphrase từ file chỉ root đọc được):

```bash
sudo crontab -e
10 3 * * * set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:env >> /var/log/env-backup-r2.log 2>&1
```

> **`/root/.dhcb-cron-env` là gì:** file `chmod 600` chứa `ENV_BACKUP_PASSPHRASE` (và
> `FEATURE_STATUS_CRON_KEY`). Cách tạo: `docs/deploy-vps-ubuntu.md` **Bước 2b**.
> Không viết passphrase thẳng vào crontab — `crontab -l` là lệnh người ta chạy hằng ngày,
> nên bí mật sẽ lộ trong những tình huống hoàn toàn bình thường (dán output đi hỏi, chụp
> màn hình). Passphrase này giải mã được **toàn bộ `.env`** và **cơ sở dữ liệu** từ bản backup trên R2.

**Khôi phục** khi cần (tải bản mới nhất, giải mã, ghi ra `.env.restored` để tự kiểm tra trước khi
đổi tên thành `.env`):

```bash
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run restore:env
```

### 7.4 Backup cấu hình hệ thống: Nginx + crontab + PM2 dump (BẮT BUỘC — phát hiện 2026-07-31)

`pg_dump` chỉ backup database, `backup:env` chỉ backup `.env` — cả hai đều KHÔNG backup cấu hình
Nginx (`/etc/nginx/`: routing theo domain, redirect, SSL), crontab (chính các dòng lệnh khiến
backup này TỰ CHẠY — mất cái này thì có cơ chế backup nhưng không có gì backup nữa), và PM2 dump
(`~/.pm2/dump.pm2`, để `pm2 resurrect` tự khởi động lại đúng tiến trình sau khi VPS hỏng/dựng
lại). `scripts/backup-system-to-r2.ts` đóng gói cả 3 thành 1 tarball, mã hoá AES-256-GCM (dùng lại
cơ chế của `backup:env`), đẩy lên **cùng bucket R2 private** ở mục 7.2.

```bash
sudo pm2 save   # BẮT BUỘC chạy trước, tạo/cập nhật ~/.pm2/dump.pm2 — nếu chưa từng chạy thì
                 # backup sẽ bỏ qua phần PM2 (script tự báo "không thấy PM2 dump")

ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run backup:system -- --dry-run   # xem trước
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run backup:system                # chạy thật
```

Thêm vào cron (chạy cùng giờ với `backup:env`, cần quyền `root` để đọc `/etc/nginx` + crontab của
user khác):

```bash
sudo crontab -e
15 3 * * * set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:system >> /var/log/system-backup-r2.log 2>&1
```

**Khôi phục** khi cần (tải bản mới nhất, giải mã, ghi ra `system-restored.tar.gz` — KHÔNG tự giải
nén/ghi đè gì, tự kiểm tra rồi khôi phục TỪNG PHẦN theo nhu cầu thật):

```bash
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run restore:system
tar -tzf system-restored.tar.gz                          # xem cấu trúc bên trong trước
sudo tar -xzf system-restored.tar.gz -C /tmp/restored     # giải nén ra chỗ tạm để xem
sudo cp -a /tmp/restored/nginx/. /etc/nginx/              # khôi phục riêng Nginx (nếu cần)
sudo crontab -u postgres /tmp/restored/crontab/postgres.txt  # khôi phục riêng crontab (nếu cần)
```

### 7.5 Khôi phục TẤT CẢ cùng lúc (VPS mới dựng lại từ đầu)

`scripts/restore-all-from-r2.ts` (`npm run restore:all`) gọi tuần tự cả 3 lệnh trên (không viết lại
logic, chỉ gộp lời gọi) — dùng khi VPS hỏng hẳn, cần khôi phục nhanh thay vì gõ tay 3 lệnh riêng.

### 7.6 Thực tế trên VPS: gộp cả 3 backup vào 1 script (KHÔNG theo đúng 3 dòng cron riêng ở trên)

Các mục 7.2–7.4 mô tả CÁCH LÀM CƠ BẢN (mỗi backup 1 dòng cron riêng). Trên VPS thật
(xác nhận 2026-07-31) đã gộp cả `backup:r2` + `backup:env` +
`backup:system` vào **1 script `/root/backup-all.sh`** (chỉ `root` đọc được, `chmod 700`), gọi bởi
**1 dòng cron duy nhất** — gọn hơn, tránh phải nhớ/nhập passphrase nhiều chỗ, và tránh chạy
`backup:r2` 2 lần (từng bị trùng giữa cron `postgres` cũ và ý định gộp):

```bash
# /root/backup-all.sh (root-only, KHÔNG nằm trong git — chứa passphrase thật)
#!/bin/bash
cd /var/www/dhcb || exit 1
export ENV_BACKUP_PASSPHRASE='passphrase-that-cua-ban'   # nháy ĐƠN: nháy kép làm hỏng ký tự $
loi=0
npm run backup:r2 -- --require-encryption || loi=1
npm run backup:env || loi=1
env -u ENV_BACKUP_PASSPHRASE pm2 save || loi=1   # không trao passphrase cho PM2
npm run backup:system || loi=1
exit $loi
```

Script này đã `export` passphrase nên `backup:r2` tự mã hoá. File không nằm trong git, nên chủ dự án
sửa tay ba chỗ: thêm `--require-encryption`, thay `set -e` bằng `|| loi=1`, và thêm `env -u …` trước
`pm2 save` như trên. Với `set -e`,
một dump hỏng làm `backup:env` và `backup:system` bị bỏ luôn đêm đó. Passphrase có ký tự `$` mà đang nằm
trong nháy kép thì đổi sang nháy đơn cũng là **đổi passphrase**: làm theo **Bước 2b** của
`docs/deploy-vps-ubuntu.md`, bản cũ chỉ mở được bằng chuỗi đã bị cắt.

Cron thật đang chạy (xác nhận 2026-07-31):

```bash
sudo crontab -l
# 10 3 * * * /root/backup-all.sh >> /var/log/backup-all.log 2>&1

sudo -u postgres crontab -l
# 0 3 * * * pg_dump dhcb | gzip > …   ← mẫu CŨ, thay bằng dòng ở đầu mục 7
# 0 4 * * 0 bash /var/www/dhcb/scripts/verify-pg-backup.sh >> /var/log/pg-restore-test.log 2>&1
```

`pg_dump` (user `postgres`, 3:00) chạy trước, `/root/backup-all.sh` (user `root`, 3:10) chạy sau —
khoảng cách 10 phút không bảo đảm tệp đã ghi xong. Dòng cron ở đầu mục 7 xử lý việc đó: `pipefail`, ghi
vào `.part`, `gzip -t`, đổi tên, rồi mới dọn bản cũ.
Lệnh `backup:r2` kiểm tra gzip và đối chiếu kích thước với R2 trước khi dọn. Kiểm tra
này chưa xác nhận được tính đầy đủ của dữ liệu SQL. `verify-pg-backup.sh`
(test khôi phục vào DB tạm) vẫn chạy riêng, chủ nhật hàng tuần, không đổi.

```bash
# An toàn — chỉ TẢI VỀ, không đụng database/Nginx/crontab nào:
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run restore:all

# Kèm khôi phục THẬT Postgres (DROP + tạo lại database đích — cần RESTORE_PSQL_URL trong .env):
ENV_BACKUP_PASSPHRASE='passphrase-cua-ban' npm run restore:all -- --restore-into dhcb --yes
```

Dù chạy gộp, phần Nginx/crontab vẫn phải tự khôi phục TỪNG PHẦN theo hướng dẫn mục 7.4 (script chỉ
tải về + giải mã, không tự ghi đè `/etc/nginx` hay crontab — tránh phá cấu hình đang chạy nếu chỉ
cần khôi phục 1 phần).

## 8. Xác nhận hoàn tất Giai đoạn A

Báo lại kết quả các bước trên (đặc biệt bước 6 — `npm run migrate:pg` chạy thành
công) để chuyển sang Giai đoạn B (Auth.js). Giai đoạn A **chưa đổi code app đang
chạy** — Postgres mới chỉ tồn tại song song, chưa có gì đọc/ghi vào đó cho tới khi
Giai đoạn B/C nối vào.
