# Cài PostgreSQL tự host trên VPS (Giai đoạn A)

> Việc TAY bạn cần tự chạy trên VPS (SSH vào `<ip-may-chu>`) — AI không có quyền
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
0 3 * * * bash -c 'set -o pipefail; f=/var/backups/dhcb_$(date +\%Y\%m\%d).sql.gz; if pg_dump dhcb | gzip > "$f.part" && gzip -t "$f.part" && mv -f "$f.part" "$f"; then echo "Dump xong: $f"; find /var/backups -name "dhcb_*.sql.gz" -mtime +7 -delete; else echo "Dump LỖI: $f"; rm -f "$f.part"; exit 1; fi' >> /var/backups/pg-dump.log 2>&1
```

Dòng này ghi ra `.part`, kiểm gzip, đổi tên, rồi **mới** dọn bản cũ. `pg_dump` lỗi thì không có dump rỗng
mang tên bản lành và bản cũ còn nguyên. Mẫu cũ (`pg_dump … | gzip > ….sql.gz && find … -delete`) lấy mã
thoát của `gzip` nên lỗi của `pg_dump` bị nuốt: crontab còn dòng đó thì thay cả dòng. Giữ nguyên `bash -c`
(`sh` của cron không có `pipefail` ở mọi bản) và dấu `\%` (cron coi `%` trần là xuống dòng).

Lưu crontab xong thì chạy tay một lần. Khối dưới lấy đúng dòng trong crontab, bỏ phần ghi log để kết quả hiện
ngay trên màn hình. Thấy `Dump xong: …` mới coi là đạt; `Dump LỖI` hoặc `LỖI` thì mã thoát khác 0:

```bash
(
  dong=$(sudo -u postgres crontab -l | grep '^[0-9*].*pg_dump' | cut -d' ' -f6- |
    sed -e 's/\\%/%/g' -e 's/ >> [^ ]* 2>&1$//')
  [ -n "$dong" ] || { echo "LỖI: crontab của postgres không có dòng pg_dump" >&2; exit 1; }
  sudo -u postgres bash -c "cd /; $dong"
)
```

`/var/backups` cần tồn tại, ghi được bởi user `postgres`, và không cho user khác đọc dump (dump là toàn bộ dữ
liệu người dùng ở dạng rõ):

```bash
sudo mkdir -p /var/backups
sudo chown postgres:postgres /var/backups
sudo chmod 750 /var/backups
```

- Siết ở **thư mục**, không đặt `umask 077` cho lệnh dump. Dump do root tạo (khối Phase 1 của
  `docs/runbook-platform-v2-production-deployment.md`) khi đó thành `0600` của root, và cron
  `verify-pg-backup.sh` chạy bằng `postgres` (mục 7.1) không đọc được bản mới nhất.
- Máy đang chạy thì kiểm **trước khi đổi** (Bước 0 ở mục 7.2): user chạy `backup:r2` phải còn đọc được thư mục này.
  Đơn giản nhất là chuyển lịch `backup:r2` sang root; để ở `opc` thì mỗi đêm nó lỗi vì không đọc được dump. Dump do
  user khác `postgres`/`root` ghi cũng bị từ chối ghi. Thứ tự làm: bước 7 và 8 ở mục 7.2.
- Sau khi đổi, user thường không liệt kê được thư mục: xem bằng `sudo ls -lt /var/backups`.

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
# Chạy trong shell root (`sudo -i`), ở thư mục app.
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
- **Dump mới nhất quá 36 giờ là lỗi**: `pg_dump` hỏng nhiều đêm liền thì không còn gì mới để đưa lên. Dump
  lành vẫn lên đủ, rồi lệnh thoát mã 1, nêu tên và tuổi dump mới nhất, và không dọn bản hết hạn trên R2.
  Tuổi tính theo giờ sửa tệp. Đổi ngưỡng bằng `BACKUP_MAX_AGE_HOURS` (số giờ lớn hơn 0; giá trị sai thì
  dừng ngay). Với lịch mỗi đêm một dump, 36 giờ báo từ đêm hỏng **thứ hai**; đặt dưới 24 thì báo ngay đêm
  đầu nhưng báo nhầm khi dump chưa ghi xong lúc 3h05.

Thêm vào cron, chạy NGAY SAU giờ `pg_dump` (mục 7) để backup mới nhất luôn được đẩy lên R2 kịp
thời. Dump chưa xong lúc 3h05 thì còn đuôi `.part`, đêm sau mới được đưa lên:

```bash
sudo crontab -e   # crontab của ROOT — user postgres không đọc được /root/.dhcb-cron-env
# Máy ĐANG có lịch dump khác thì chưa dùng dòng này: xem bước 7 ở phần chuyển đổi bên dưới.
# 3h05 sáng — 5 phút sau pg_dump (0 3 * * *) để chắc chắn file đã ghi xong local trước khi upload:
5 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:r2 -- --require-encryption; } >> /var/log/pg-backup-r2.log 2>&1
```

`set -a` là bắt buộc, lý do ở `docs/deploy-vps-ubuntu.md` **Bước 2b**. Nếu crontab của `postgres` còn
dòng `backup:r2` cũ thì xoá dòng đó, kẻo mỗi đêm vẫn có một lượt chạy không passphrase. Sửa cron xong thì
chạy tay một lần bằng khối ở **Bước 2b** đó, thấy `✅ Hoàn tất` của chính lượt này.

An toàn chạy lại nhiều lần — file đã có trên R2 (đúng kích thước) sẽ tự bỏ qua, nên nếu R2 lỗi
vài ngày, lần chạy kế tiếp tự bù các ngày còn thiếu. Mặc định giữ 30 ngày trên R2
(`BACKUP_KEEP_DAYS`), tự xoá bản cũ hơn (cả `.sql.gz` lẫn `.sql.gz.enc`), và chỉ xoá khi đã đối
chiếu được một bản mới trên R2.

#### Chuyển từ bản rõ sang bản mã hoá (làm một lần trên máy chủ đang chạy)

⚠️ **Merge vào `main` là triển khai**: GitHub Actions chạy `scripts/deploy.sh` trên máy chủ ngay sau đó, và lượt
sao lưu kế tiếp đã chạy bằng mã mới. Phần "Trước khi merge" phải xong trước.

Máy production từ 2026-12-14 là Oracle Linux 9 (`docs/ops/MIGRATION-ORACLE-2026-12.md`): đăng nhập bằng `opc`,
không SSH thẳng bằng root, sao lưu lúc 03:05 **UTC** (10:05 giờ Việt Nam). Khối nào đụng `/root/`, crontab của
user khác, `/var/log` hay `/var/backups` thì chạy trong shell root: gõ `sudo -i` trước, rồi mới dán khối đó.

**Trước khi merge**

**Bước 0 — Kiểm kê.** Các mục trong tài liệu này ghi theo VPS cũ; chưa ai xác nhận máy Oracle đặt lịch, dump và
app ở đâu. Trong shell root, dán cả khối (chỉ đọc, không sửa gì):

```bash
(
  # Chỉ in các mảnh có trong danh sách dưới đây, KHÔNG BAO GIỜ in nguyên dòng: crontab và script có thể chứa bí mật.
  trich() {
    LC_ALL=C awk -v ds='pg_dump backup:r2 backup:env backup:system backup-pg-to-r2 backup-env-to-r2 backup-system-to-r2 rclone .dhcb-cron-env --require-encryption' '
      /^[ \t]*#/ { next }
      /ENV_BACKUP_PASSPHRASE["\047]?[ \t]*[+]?=/ { gan = 1 }
      {
        ra = ""; lich = ""
        for (i = 1; i <= 5 && tolower($i) ~ /^([*]|[0-9][0-9]?|sun|mon|tue|wed|thu|fri|sat)([,\/-]([*]|[0-9][0-9]?|sun|mon|tue|wed|thu|fri|sat))*$/; i++) lich = lich " " $i
        if (i == 6) ra = lich ($6 ~ /^(root|opc|postgres)$/ ? " user=" $6 : "")
        if ($1 ~ /^@(reboot|hourly|daily|midnight|weekly|monthly|yearly|annually)$/) ra = " " $1
        lich = ra
        n = split(ds, ten, " ")
        for (i = 1; i <= n; i++) if (index($0, ten[i])) ra = ra " " ten[i]
        if (/pm2 +save/) ra = ra " pm2-save"
        if (/(^|[ \t;&{(])set +(-[a-z]*e|-o +errexit)/) ra = ra " [set -e]"
        if (/(^|[ \t;&{(])set +(-[a-z]*a|-o +allexport)/) ra = ra " [set -a]"
        if (/(^|[ \t;&{(])export[ \t]/) ra = ra " [export" (/ENV_BACKUP_PASSPHRASE/ ? " ENV_BACKUP_PASSPHRASE" : "") "]"
        if (/(^|[ \t;&{(])([.]|source)[ \t]+[^ \t]/ || /^[ \t]*EnvironmentFile[ \t]*=/) ra = ra " [nạp tệp]"
        if (/^[ \t]*User[ \t]*=/) { t = $0; gsub(/^[^=]*=|[ \t]/, "", t); ra = ra " user=" (t ~ /^(root|opc|postgres)$/ ? t : "(khác)") }
        if (/backup[:-].*&&/) ra = ra " [nối && sau backup]"
        for (i = 1; i <= NF; i++) {
          t = $i; sub(/^[0-9&]*>+/, "", t); sub(/^["\047({]+/, "", t); sub(/["\047);}&|]+$/, "", t)
          if (t ~ /^\/(etc|home|opt|root|srv|usr|var)\/[A-Za-z0-9_.\/-]+[.](sh|log)$/) ra = ra " " t
          if ($(i - 1) == "cd" && t ~ /^(~|\/(home|opt|root|srv|usr|var))(\/[A-Za-z0-9_.-]+)*$/) ra = ra " cd:" t
        }
        if (ra != "") print "  dòng " NR ":" ra (ra == lich ? " (lệnh khác)" : "")
      }
      END { print "  có gán biến ENV_BACKUP_PASSPHRASE ở đây: " (gan ? "có" : "không") }'
  }
  # Tìm trên đĩa của máy, bỏ qua ổ mạng: quét chúng có thể rất lâu hoặc tốn phí.
  tim() {
    find / \( -path /proc -o -path /sys -o -path /run -o -name node_modules -o -fstype nfs -o -fstype nfs4 -o -fstype cifs \
      -o -fstype fuse.rclone -o -fstype fuse.s3fs -o -fstype fuse.sshfs \) -prune -o "$@" 2>/dev/null
  }
  echo "== Giờ máy (cron chạy theo múi giờ này): $(date '+%F %T %Z')"
  for u in root opc postgres; do echo "== crontab của $u"; crontab -l -u "$u" 2>/dev/null | trich; done
  echo "== Tệp cron hệ thống, script và unit có lệnh sao lưu"
  { ls /etc/crontab /etc/cron.d/* 2>/dev/null
    grep -rIlsE 'pg_dump|backup:(r2|env|system)|backup-(pg|env|system)-to-r2|rclone' /etc /usr/local /opt /root /home \
      --exclude-dir={node_modules,.git,.xtemplates,docs} --exclude='*.ts' --exclude='.env*' --exclude='.*history'
  } | sort -u | while IFS= read -r f; do echo "-- $f"; trich < "$f"; done
  echo "== systemd timer"
  systemctl list-timers --all --no-pager
  echo "== Dump trên máy (mới nhất ở cuối): giờ sửa, byte, chủ, quyền, tệp"
  tim -type f \( -name '*.sql.gz*' -o -name '*.dump' \) -printf '%TY-%Tm-%Td %TH:%TM %s %u:%g %m %p\n' | sort | tail -n 15
  ls -ld /var/backups
  echo "== Thư mục app (chủ, đường dẫn) và user chạy PM2"
  tim -name ecosystem.config.cjs -printf '%u %h\n'
  ps -eo user:12,args | awk '/[G]od Daemon/ { print "PM2 chạy bằng " $1 }'
  echo "== Lệnh mà cron gọi được (PATH của cron, không phải của shell này)"
  for c in node npm pm2 pg_dump; do
    echo "$c: $(env -i PATH=/usr/bin:/bin sh -c "command -v $c" || echo 'KHÔNG CÓ')"
  done
)
```

Khối này không in dòng gốc nào: mỗi dòng crontab hay script chỉ hiện lịch, tên lệnh, đường dẫn `.sh`/`.log`, thư mục
sau `cd` và vài dấu hiệu có/không. Đường dẫn và tên tệp thì in nguyên, nên vẫn đọc lướt trước khi gửi đi. Dòng ghi
`(lệnh khác)` hay thiếu lịch là dạng khối không nhận ra: tự mở ra xem trên máy, đừng dán nguyên văn. Dùng kết quả để
sửa các bước sau:

| Kiểm kê thấy                                                                                                           | Thì                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Thư mục app khác `/var/www/dhcb`                                                                                       | thay đường dẫn trong mọi khối                                                                                  |
| Dump không nằm ở `/var/backups`                                                                                        | thay đường dẫn, và đặt `BACKUP_DIR` cho `backup:r2`                                                            |
| Một script gộp (kiểu `/root/backup-all.sh`)                                                                            | sửa chính script đó theo mục 7.6, **không** thêm dòng cron của mục 7.2–7.4 kẻo chạy hai lần                    |
| `backup:r2` nằm trong crontab của `opc` hay systemd timer                                                              | sau khi triển khai, chuyển lịch sang crontab của root (bước 7); để nguyên thì bước 8 làm nó mất quyền đọc dump |
| Không chỗ nào gọi `backup:r2`                                                                                          | máy sao lưu bằng công cụ khác: thay đổi này **chưa** bảo vệ gì cho tới khi có lịch gọi `backup:r2`             |
| Passphrase tới được `npm`: `[export ENV_BACKUP_PASSPHRASE]`, hoặc `[set -a]` kèm `[nạp tệp]`, hoặc unit có `[nạp tệp]` | mã hoá bật ngay lượt đầu sau khi merge: bước 1 dưới đây là bắt buộc                                            |
| `npm` hay `node` là `KHÔNG CÓ`                                                                                         | thêm `PATH=…` có thư mục chứa `node` vào đầu crontab của root (tìm bằng `command -v node` của user chạy app)   |
| PM2 chạy bằng `opc`                                                                                                    | mọi lệnh `pm2` chạy bằng `opc`, ngoài shell root; `backup:system` cần `PM2_DUMP_PATH=/home/opc/.pm2/dump.pm2`  |

**Bước 1 — Passphrase cất ngoài máy chủ phải đúng là chuỗi máy chủ đang dùng.** Passphrase có ký tự `$` mà không
bọc nháy đơn thì shell đã cắt mất một phần. Trong shell root, dán khối dưới rồi gõ chuỗi lấy từ nơi cất **ngoài**
máy chủ; phải thấy `✅`:

```bash
(
  cd /var/www/dhcb || exit 1
  IFS= read -rsp 'Passphrase: ' ENV_BACKUP_PASSPHRASE; echo; export ENV_BACKUP_PASSPHRASE
  npm run restore:env && rm -f .env.restored
)
```

Nhìn cả dòng `Tải "env-backups/env_<ngày>.enc"`: ngày (theo UTC) phải là hôm nay hoặc hôm qua, và từ 2026-12-14 trở
đi. Ngày cũ hơn là bản của VPS trước, nên ✅ khi đó **không** chứng minh gì về máy này; `backup:env` ở đây cũng đang
không chạy, tìm nguyên nhân trước.

Báo `Giải mã thất bại` thì **chưa merge**: tìm lại chuỗi đúng, hoặc đổi passphrase theo **Bước 2b** của
`docs/deploy-vps-ubuntu.md`. Mất nó là mất mọi bản sao đã mã hoá.

**Bước 2 — Để một lệnh lỗi không kéo theo lệnh sau.** `backup:r2` mới thoát mã 1 trong nhiều trường hợp hơn. Script gộp
có `[set -e]` thì đổi sang `|| loi=1` (mục 7.6). Dòng có `[nối && sau backup]`, kiểu `backup:r2 && backup:env`, cũng vậy:
tách mỗi lệnh một dòng cron, hoặc đổi `&&` giữa các lệnh sao lưu thành `;`. Để nguyên thì đêm nào `backup:r2` lỗi là
mất luôn `backup:env` với `backup:system`. Dòng `pg_dump` đang có thì **giữ nguyên**, chưa đụng tới.

**Bước 3 — Dump mới nhất phải dưới 36 giờ tuổi** (mục "Dump trên máy"). Cũ hơn thì `pg_dump` đang hỏng: sửa trước,
nếu không `backup:r2` mới báo lỗi mỗi đêm.

**Sau khi triển khai xong** (tab Actions xanh)

Làm đúng thứ tự: lịch cũ chỉ được gỡ khi lịch mới đã chạy đạt, để không đêm nào thiếu bản sao. Lịch mới của `backup:r2`
là crontab của **root**, nên bước chạy tay cũng chạy trong shell root: chạy bằng user khác thì đạt cũng không chứng
minh cron sẽ đạt.

4. Tạo `/root/.dhcb-cron-env` nếu chưa có, rồi trong shell root chạy tay `backup:r2` (hai khối ở **Bước 2b** của
   `docs/deploy-vps-ubuntu.md`). Lần đầu script đưa lại mọi dump còn trong `BACKUP_DIR` dưới dạng `.enc`, dump cũ
   trước. Nếu lượt này đứt giữa chừng thì chạy lại cho xong: "bản mới nhất" tính theo giờ đưa lên R2, nên lúc đứt
   nó có thể là một bản cũ. `restore:r2` sẽ đòi `--key` khi thấy tên bản khác mang ngày mới hơn.
5. `npm run restore:r2 -- --list` phải thấy bản `.sql.gz.enc` của dump mới nhất.
6. **Khôi phục thử bản mã hoá** vào database tạm theo `docs/kiem-thu-restore-into-staging.md`, dùng
   passphrase lấy từ nơi cất ngoài máy chủ (để kiểm luôn rằng bản cất đó đúng).
7. Đặt lịch `backup:r2` trong crontab của root, có `--require-encryption`. Lượt dump đang có chạy lúc 03:05, nên trong
   lúc chuyển đặt **03:35** (Bước 0 cho thấy giờ dump khác thì đặt sau nó ít nhất 30 phút): chạy cùng phút là bắt gặp
   dump chưa có hoặc đang ghi dở.

   ```bash
   35 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:r2 -- --require-encryption; } >> /var/log/pg-backup-r2.log 2>&1
   ```

   Máy dùng script gộp thì sửa script (mục 7.6), giữ giờ cũ. **Không** thêm cờ này trước khi triển khai: mã cũ bỏ qua
   cờ và vẫn đưa bản rõ lên. Hôm sau, log của **chính lịch này** đạt khi có đủ hai dòng:
   `Upload <dump đêm đó>.sql.gz.enc … xong.` rồi `✅ Hoàn tất`. `✅` mà `upload 0` là **chưa đạt**: lịch chạy nhưng
   không đưa được gì mới. Đạt rồi mới gỡ dòng `backup:r2` cũ ở `opc` hay systemd timer.
   - Đêm hai lịch chồng nhau, dòng cũ không có passphrase vẫn đưa bản **rõ** của dump đêm đó lên R2. Việc này đã báo
     trước, không mất gì: bản đó tự hết hạn như các bản rõ cũ.
   - Dòng cũ **có** passphrase thì nó đưa `.enc` lên trước, nên lịch mới luôn `upload 0`. Khi đó thêm `#` vào đầu dòng cũ
     một đêm rồi xem lại; lịch mới hỏng thì dump vẫn còn trên máy và lượt sau đưa bù.

8. Sau khi bước 7 đạt: đặt quyền `/var/backups` rồi thêm dòng cron `pg_dump` của `postgres` theo đầu mục 7, chạy tay
   khối ở đó (nó chạy đúng bằng `postgres`) tới khi thấy `Dump xong: …`. Dòng `pg_dump` cũ (trong script gộp hay
   crontab khác) thì **giữ lại**. Hôm sau `/var/backups/pg-dump.log` có `Dump xong` đúng giờ lịch và `backup:r2` đưa
   được dump đó lên thì mới gỡ dòng cũ. Hai dòng cách nhau ít nhất 10 phút: dòng cũ lúc 03:05 thì tạm đặt dòng mới
   `50 2`. Gỡ xong có thể đưa về giờ chuẩn: dump `0 3`, `backup:r2` `5 3`.
   Dòng cũ do user khác `postgres`/`root` ghi thì nó hỏng ngay khi đổi quyền: chưa thấy `Dump xong` của `postgres`
   thì trả lại chủ và quyền cũ (dòng `ls -ld` ở Bước 0).
9. **Bản rõ cũ: để tự hết hạn.** Script giữ chúng tới khi quá `BACKUP_KEEP_DAYS` (30 ngày) rồi tự xoá.

⚠️ **Xoá bản rõ sớm là mất điểm khôi phục.** Script chỉ tạo bản `.enc` cho dump còn trong `BACKUP_DIR` (mẫu cron
giữ khoảng 7 ngày). Bản rõ của những ngày cũ hơn là bản **duy nhất** của ngày đó: xoá là không quay lại được mốc
ấy nữa. Chỉ xoá sớm khi có lý do rõ, ví dụ nghi bucket bị lộ, và **sau khi bước 6 thành công**. Trước khi xoá, so
`--list`: tải về (`--download --key …`) những ngày cần giữ mà chưa có `.enc`. Cách xoá: Cloudflare Dashboard → R2 →
bucket sao lưu → thư mục `pg-backups/` → chọn các object kết thúc bằng `.sql.gz` (**không** chọn `.sql.gz.enc`) →
Delete.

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
10 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:env; } >> /var/log/env-backup-r2.log 2>&1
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
15 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:system; } >> /var/log/system-backup-r2.log 2>&1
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

### 7.6 Script gộp cả 3 backup (thay cho 3 dòng cron riêng ở trên)

Các mục 7.2–7.4 mô tả CÁCH LÀM CƠ BẢN (mỗi backup 1 dòng cron riêng). **VPS cũ** (xác nhận 2026-07-31) đã gộp
`backup:r2` + `backup:env` + `backup:system` vào **1 script `/root/backup-all.sh`** (chỉ `root` đọc được,
`chmod 700`), gọi bởi **1 dòng cron duy nhất**. Máy Oracle hiện tại dùng kiểu nào thì **chưa xác nhận**: xem kết
quả Bước 0 ở mục 7.2, thấy script gộp thì sửa theo mẫu này:

```bash
#!/bin/bash
# /root/backup-all.sh (root-only, KHÔNG nằm trong git — chứa passphrase thật)
cd /var/www/dhcb || exit 1
export ENV_BACKUP_PASSPHRASE='passphrase-that-cua-ban'   # nháy ĐƠN: nháy kép làm hỏng ký tự $
loi=0
npm run backup:r2 -- --require-encryption || loi=1
npm run backup:env || loi=1
env -u ENV_BACKUP_PASSPHRASE pm2 save || loi=1   # không trao passphrase cho PM2
npm run backup:system || loi=1
exit $loi
```

Script này `export` passphrase nên `backup:r2` tự mã hoá. File không nằm trong git, nên chủ dự án sửa tay:

- **Trước khi merge**: thay `set -e` bằng `|| loi=1`, và thêm `env -u …` trước `pm2 save`. Với `set -e`, một dump
  hỏng hay quá cũ làm `backup:env` và `backup:system` bị bỏ luôn đêm đó.
- **Sau khi triển khai**: thêm `--require-encryption`.
- Script đang có dòng `pg_dump` (mẫu trên không có) thì **giữ dòng đó ở trước `backup:r2`**, thêm `|| loi=1`. Chỉ bỏ khi
  dòng cron `pg_dump` của `postgres` đã chạy đạt theo lịch (bước 8 ở mục 7.2); bỏ sớm là mất dump của những đêm đó.
- PM2 chạy bằng user khác root thì `pm2 save` của root lưu một danh sách rỗng: đổi thành
  `sudo -u opc -H pm2 save` (thay `opc` bằng user kiểm kê thấy).
- Passphrase có ký tự `$` mà đang nằm trong nháy kép thì đổi sang nháy đơn cũng là **đổi passphrase**: làm theo
  **Bước 2b** của `docs/deploy-vps-ubuntu.md`, bản cũ chỉ mở được bằng chuỗi đã bị cắt.

Sửa xong thì chạy tay một lần trong shell root. Kết quả hiện ngay trên màn hình, `echo $?` gõ liền sau phải in `0`:

```bash
/root/backup-all.sh
```

Lịch trên VPS cũ (xác nhận 2026-07-31):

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
