# Triển khai lên VPS Ubuntu Server

> Hướng dẫn này dành cho người mới — giải thích từng bước từ cài môi trường đến HTTPS.
> Đọc hết một lần trước khi bắt đầu để hiểu tổng thể.
>
> **Dự án deploy bằng VPS (Express `server.ts` + PM2 + Nginx) — KHÔNG dùng Vercel.**
>
> Muốn thêm Cloudflare (CDN + chống DDoS, miễn phí) trước VPS này? Xem
> `docs/cloudflare-setup.md` — làm SAU KHI app đã chạy ổn qua Nginx (hướng dẫn dưới đây).

---

## Kiến trúc tổng quan

```
Internet
   │
[Nginx :443]  ← nhận HTTPS, tên miền, gzip, serve file audio tĩnh /uploads/
   │
[Express :3001]  ← server.ts: api/*.ts (auth Bearer token tự viết) + phục vụ React build (dist/)
   │
[PostgreSQL tự host]  ← database (user, lịch sử học, tts_cache...) — cùng VPS
   │
[Cloudflare R2 hoặc /uploads/ local]  ← audio cache TTS/phát âm (STORAGE_DRIVER)
```

App chạy bằng **PM2** trên **Node.js 22** (yêu cầu tối thiểu — dùng cho `tsx`/ESM và các
thư viện hiện tại, không còn ràng buộc riêng nào từ Supabase).

---

## Thông tin VPS thực tế đang dùng

| Mục           | Giá trị                                            |
| ------------- | -------------------------------------------------- |
| OS            | Ubuntu 24.04 (3 vCPU / 3GB RAM)                    |
| Node          | v22.x (cài hệ thống, đường dẫn `/usr/bin/node`)    |
| Thư mục app   | `/var/www/dhcb`                                    |
| Port app      | **3001**                                           |
| Domain chính  | `donghanhcungban.org`, `en-vi.donghanhcungban.org` |
| Domain phụ    | `donghanhcungban.com`, `en-vi.donghanhcungban.com` |
| Audio storage | **Cloudflare R2** (`STORAGE_DRIVER=r2`)            |
| PM2 app name  | `dhcb` (3 cluster workers)                         |
| Database      | PostgreSQL `dhcb`, user `dhcb_app`                 |

> Xem chi tiết bảng so sánh **Cấu hình tối thiểu vs Cấu hình khuyến nghị** tại [`docs/system-requirements.md`](system-requirements.md).

---

## ✅ Checklist trước khi bắt đầu

| Tiện ích                       | Bắt buộc?      | Bước      |
| ------------------------------ | -------------- | --------- |
| PostgreSQL tự host + bảng      | ✅             | Bước 0    |
| Firewall `ufw`                 | ✅ Nên có      | Bước 1    |
| Node.js 22                     | ✅             | Bước 2    |
| Nginx + PM2 + log rotation     | ✅             | Bước 3    |
| `.env` đủ key                  | ✅             | Bước 4    |
| HTTPS (Let's Encrypt)          | ✅             | Bước 7    |
| Pre-cache audio (seed scripts) | ⬜ Khuyên dùng | Bước 8    |
| Backup uploads                 | ⬜ Tùy chọn    | mục riêng |

---

## Bước 0 — Cài PostgreSQL tự host + tạo bảng

App **không chạy được** nếu chưa có database. Xem hướng dẫn đầy đủ (cài đặt, tạo user
riêng không dùng superuser, backup) tại **`docs/setup-postgresql-vps.md`** — tóm tắt:

1. Cài PostgreSQL 16+ qua `apt`, tạo database `dhcb` + user riêng `dhcb_app`
   (không dùng superuser cho app).
2. Ghi connection string vào `.env` VPS: `DATABASE_URL=postgresql://dhcb_app:MAT_KHAU@localhost:5432/dhcb`.
3. Áp schema: `npm run migrate:pg` (đọc `postgres/schema.sql` + mọi file trong
   `postgres/migrations/*.sql` chưa chạy — tạo bảng `users`, `sessions`, `profiles`,
   `daily_usage`, `tts_cache`, `pronunciations`, `learning_progress`... quyền kiểm tra
   nằm trong code `api/`, không còn Row Level Security của Supabase).
4. Thiết lập cron `pg_dump` backup hàng ngày (Postgres tự host không có backup tự động
   như Supabase — xem mục 7 của `docs/setup-postgresql-vps.md`).

> Dùng `STORAGE_DRIVER=local` (mặc định) thì **không cần** cấu hình Cloudflare R2 —
> audio lưu thẳng vào thư mục `uploads/` trên VPS.

---

## Bước 1 — Bật firewall (ufw)

```bash
sudo ufw allow OpenSSH      # cổng 22 — đừng quên, kẻo tự khóa mình ngoài SSH
sudo ufw allow 'Nginx Full' # cổng 80 (HTTP) + 443 (HTTPS)
sudo ufw enable
sudo ufw status
```

> Express chạy ở cổng 3001 — **không cần mở ra ngoài** (chỉ Nginx gọi nội bộ).

---

## Bước 2 — Cài Node.js 22

### Cách A: Cài qua NodeSource (Node hệ thống — đơn giản hơn, đang dùng)

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v   # phải ra v22.x.x
which node   # lấy đường dẫn → dùng ở Bước 5, ví dụ: /usr/bin/node
```

### Cách B: Dùng NVM (nếu cần chạy nhiều version Node song song)

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install 22
nvm which 22   # lấy đường dẫn → dùng ở Bước 5
```

> VPS hiện tại dùng **Cách A** (`/usr/bin/node`).

---

## Bước 3 — Cài Nginx, PM2 và log rotation

```bash
sudo apt update && sudo apt install -y nginx

npm install -g pm2

pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
```

---

## Bước 2b — Nơi cất secret cho các job cron (đọc TRƯỚC khi tạo cron)

> **Luật: không viết mật khẩu thẳng vào crontab.** Ai đọc được `crontab -l` là thấy hết — và
> `crontab -l` là lệnh người ta chạy hằng ngày để xem lịch, nên bí mật lộ ra trong những tình
> huống hoàn toàn bình thường: dán output đi hỏi, chụp màn hình, gửi log.
>
> Nguy hiểm nhất là `ENV_BACKUP_PASSPHRASE`: nó giải mã **mọi bản backup** trên R2: `.env`, cấu
> hình hệ thống và cơ sở dữ liệu (`.sql.gz.enc`). Ai có nó cộng một file backup là mở được toàn bộ
> secret của dự án — `DATABASE_URL`, khoá AI, khoá SePay — và dữ liệu người dùng. Một dòng crontab
> đánh đổi tất cả.

Cất secret của cron vào một file chỉ root đọc được:

```bash
sudo install -m 600 /dev/null /root/.dhcb-cron-env
sudo nano /root/.dhcb-cron-env
```

Nội dung (mỗi dòng một biến, không có `export`, giá trị bọc trong **nháy đơn**):

```bash
ENV_BACKUP_PASSPHRASE='<passphrase-that>'
FEATURE_STATUS_CRON_KEY='<khoa-that-khop-.env>'
```

> **Nháy đơn là bắt buộc.** Shell đọc file này: không có nháy (hoặc dùng nháy kép) thì phần sau ký tự
> `$` bị thay mất mà không báo lỗi, và bản sao được mã hoá bằng chuỗi khác với chuỗi đã cất. Passphrase
> không được chứa chính dấu nháy đơn; tạo bằng `openssl rand -base64 32` thì không vướng.

Rồi trong crontab, nạp file đó thay vì viết giá trị ra:

```cron
5 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:r2 -- --require-encryption; } >> /var/log/pg-backup-r2.log 2>&1
10 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:env; } >> /var/log/env-backup-r2.log 2>&1
15 3 * * * { set -a; . /root/.dhcb-cron-env; set +a; cd /var/www/dhcb && npm run backup:system; } >> /var/log/system-backup-r2.log 2>&1
0 0,12 * * * . /root/.dhcb-cron-env && curl -s -X POST -H "x-cron-key: $FEATURE_STATUS_CRON_KEY" https://en-vi.donghanhcungban.org/api/admin-feature-status >/dev/null 2>&1
```

> **`set -a` là bắt buộc.** File trên không có `export`, nên `. file && npm run …` chỉ đặt biến
> trong shell của cron: tiến trình `npm` **không** nhận được `ENV_BACKUP_PASSPHRASE`. `set -a` làm mọi
> biến nạp sau đó được export, `set +a` tắt lại. (Dòng `curl` không cần vì chính shell thay biến.)
> Cron cũ còn viết `. /root/.dhcb-cron-env && cd …` thì sửa theo mẫu này.
>
> Giữ cặp `{ …; }` bọc cả dòng: thiếu nó thì lỗi đọc file secret (mất file, sai quyền) không vào log,
> và lượt sao lưu dừng mà không để lại dấu vết.
>
> `backup:r2` đọc dump từ `/var/backups`, đúng nơi cron `pg_dump` ghi ra. Chỉ đặt `BACKUP_DIR` khi cron
> `pg_dump` của bạn thật sự ghi chỗ khác.
>
> Các dòng này nằm trong crontab của **root** (`sudo crontab -e`): user khác không đọc được file.

**Sửa cron xong thì chạy tay một lần**, đừng chờ tới đêm: lỗi của cron chỉ nằm trong tệp log. Khối này cần
shell **root** (`sudo -i` trước, rồi mới dán):

```bash
(
  set -a; . /root/.dhcb-cron-env; set +a
  cd /var/www/dhcb && npm run backup:r2 -- --require-encryption
)
```

Kết quả hiện ngay trên màn hình. Đạt là có dòng `✅ Hoàn tất` và `echo $?` gõ liền sau đó in `0`. Đừng xem
`/var/log/pg-backup-r2.log` để kết luận cho lượt này: dòng `✅` trong đó có thể là của đêm trước.

Kiểm quyền file (phải là `-rw-------`):

```bash
sudo ls -l /root/.dhcb-cron-env
```

**Kiểm passphrase đã cất** (làm sau lượt `backup:r2` đầu tiên và mỗi lần đổi passphrase). Dùng chuỗi
lấy từ nơi cất **ngoài máy chủ**, không nạp từ file trên. Trong shell root, dán cả khối kể cả cặp ngoặc; khi hiện
`Passphrase:` thì gõ hoặc dán passphrase rồi Enter, màn hình không hiện chữ:

```bash
(
  cd /var/www/dhcb && thu=$(mktemp -d /root/thu-giai-ma.XXXXXX) || exit 1
  trap 'rm -rf "$thu"' EXIT   # dọn cả khi gõ sai: bản tải về nằm lại nếu không giải mã được
  IFS= read -rsp 'Passphrase: ' ENV_BACKUP_PASSPHRASE; echo; export ENV_BACKUP_PASSPHRASE
  npm run restore:r2 -- --download --out "$thu/thu.sql.gz"   # phải thấy "Đã giải mã và xác thực"
)
```

**Nếu lỡ `export` passphrase rồi chạy `deploy.sh` hoặc `pm2` trong cùng shell:** passphrase đã nằm trong môi
trường của app và trong `~/.pm2/dump.pm2` dạng rõ, và `pm2 reload` **không** gỡ nó ra. Thoát hẳn phiên SSH,
đăng nhập lại (shell mới không còn biến đó), rồi:

```bash
cd /var/www/dhcb
pm2 delete dhcb                    # app ngừng vài giây
pm2 start ecosystem.config.cjs
pm2 save
rm -f ~/.pm2/dump.pm2.bak          # bản lưu trước đó cũng chứa passphrase

# Kiểm: cả hai lệnh phải không in ra gì (chỉ in tên tệp, không in giá trị)
grep -l ENV_BACKUP_PASSPHRASE ~/.pm2/dump.pm2*
grep -lz '^ENV_BACKUP_PASSPHRASE=' /proc/[0-9]*/environ 2>/dev/null
```

Lệnh cuối còn in ra dòng nào thì tiến trình đó vẫn giữ passphrase; thường là daemon PM2 được khởi động từ
shell cũ. Khi đó chạy `pm2 kill && pm2 resurrect` (mọi app trên máy dừng vài giây) rồi kiểm lại. Nếu output
`pm2 jlist`, `pm2 env` hay tệp dump đã ra khỏi máy chủ thì coi như lộ, làm tiếp phần dưới.

**Nếu lỡ để lộ passphrase** (dán vào chat, chụp màn hình, commit nhầm): bản cũ trên R2 vẫn mã hoá bằng
passphrase cũ, đổi khoá không làm chúng an toàn trở lại. Làm đúng thứ tự:

1. Sửa passphrase mới vào file trên (và `/root/backup-all.sh` nếu đang dùng), cất bản mới ngoài máy chủ.
2. Tạo một dump **mới** (khối `pg_dump` ở Phase 1 của `docs/runbook-platform-v2-production-deployment.md`,
   hoặc chờ cron đêm), rồi chạy `backup:r2`, `backup:env`, `backup:system`. Cần dump mới vì `backup:r2`
   **không** mã hoá lại dump đã có trên R2: nó báo "bỏ qua" và vẫn `✅`.
3. Chạy phần _Kiểm passphrase đã cất_ ở trên với passphrase mới, rồi khôi phục thử bản đó.
4. Chỉ khi bước 3 thành công mới xoá các bản cũ trên R2 (`.env`, hệ thống, `.sql.gz.enc`).

```bash
openssl rand -base64 32     # passphrase backup mới
openssl rand -hex 32        # FEATURE_STATUS_CRON_KEY mới (nhớ sửa cả .env rồi pm2 reload)
```

---

## Bước 3a — Tạo swap (làm TRƯỚC lần deploy đầu tiên)

> **Vì sao bắt buộc, không phải "nên có".** Số đo thật trên VPS ngày 2026-08-26:
>
> ```
> free -h  →  total 2.9Gi · used 1.1Gi · available 1.8Gi · Swap 0B
> pm2 list →  3 instance dhcb: 218 + 218 + 231 MB (+ pm2-logrotate 57 MB)
> ```
>
> Lúc rảnh thì dư dả. Nhưng `scripts/deploy.sh` chạy `npm ci` + `npm run build` **ngay trên
> máy đang phục vụ** — Vite cộng `tsc -b` 16 workspace ngốn thêm 1–1,5 GB ở đỉnh. Cộng vào
> 1,1 GB đang chạy là chạm trần 2,9 GB. Không có swap thì kernel gọi OOM killer, và OOM
> killer **không chọn tiến trình "đáng chết"**: nó có thể giết PostgreSQL giữa lúc deploy.
>
> Swap không làm máy nhanh hơn. Nó đổi "OOM giết mất một dịch vụ" lấy "deploy chậm hơn vài
> chục giây" — đó là toàn bộ mục đích.

```bash
cd /var/www/dhcb
sudo bash scripts/setup-swap.sh 6G
```

Script tự kiểm đĩa còn trống (đòi dư ít nhất 2 GB sau khi trừ swap), hỏi xác nhận trước khi
ghi, ghi `/etc/fstab` để swap sống qua reboot, và đặt `vm.swappiness=10` — kernel chỉ chạm
vào swap khi RAM thật sự cạn, chứ không đẩy dữ liệu sang sớm làm chậm máy.

Kiểm lại sau khi chạy:

```bash
free -h            # dòng Swap phải khác 0B
swapon --show
cat /proc/sys/vm/swappiness   # 10
```

Gỡ ra nếu cần: `sudo swapoff /swapfile && sudo rm -f /swapfile`, rồi xoá dòng `/swapfile`
trong `/etc/fstab`.

## Bước 3b — Cài Redis local (bắt buộc trước khi bật cluster mode nhiều tiến trình)

> Vì sao cần: cluster mode (`instances: 'max'` trong `ecosystem.config.cjs`) chạy N tiến
> trình Node song song, mỗi tiến trình vốn đếm rate limit bằng `Map` riêng trong bộ nhớ
> (xem `api/_lib/security.ts`) — nếu không dùng chung 1 nơi đếm, 1 IP có thể vượt giới hạn
> gấp N lần (N = số tiến trình), kể cả giới hạn gọi AI trả phí (Claude/Whisper/TTS). Cài
> Redis NGAY TRÊN VPS app hiện tại (không cần VPS riêng — đó là việc của GĐ2 ở cuối file
> này, dành cho quy mô lớn hơn nhiều) là cách rẻ nhất và độ trễ thấp nhất để giải quyết,
> vì rate limit chỉ dùng nội bộ giữa các tiến trình trên CÙNG máy, không cần lộ ra mạng
> ngoài. Nếu bỏ qua bước này: app vẫn chạy bình thường (rơi về `Map` in-memory, tự động
> cảnh báo ở log khởi động — xem `warnIfClusterWithoutRedis()`), chỉ là rate limit lỏng
> hơn khi có traffic đông.

```bash
sudo apt install -y redis-server
```

Đặt mật khẩu cho Redis (không để trắng, kể cả khi chỉ nghe cổng localhost — phòng trường
hợp cấu hình mạng thay đổi sau này):

```bash
sudo nano /etc/redis/redis.conf
```

Tìm dòng `# requirepass foo bar` (khoảng dòng bắt đầu bằng `#requirepass`), bỏ comment và
đổi thành mật khẩu mạnh riêng của bạn:

```conf
requirepass mat-khau-redis-that-cua-ban
```

Xác nhận Redis CHỈ nghe cổng nội bộ (mặc định `bind 127.0.0.1 -::1` đã đúng — không cần
sửa gì thêm, không mở port 6379 ra ngoài qua `ufw`):

```bash
grep '^bind' /etc/redis/redis.conf
```

Khởi động lại Redis để áp dụng mật khẩu, rồi kiểm tra chạy được:

```bash
sudo systemctl restart redis-server
sudo systemctl enable redis-server   # tự khởi động lại cùng VPS sau khi reboot
redis-cli -a 'mat-khau-redis-that-cua-ban' ping   # phải trả về PONG
```

Ghi lại giá trị `REDIS_URL` để dán vào `.env` ở Bước 4 ngay sau đây:

```
REDIS_URL=redis://:mat-khau-redis-that-cua-ban@127.0.0.1:6379
```

---

## Bước 4 — Clone code, tạo `.env`, cài đặt, build

```bash
cd /var/www
git clone https://github.com/www-donghanhcungban-org/dhcb.git dhcb
cd dhcb

mkdir -p logs uploads

nano .env
```

Nội dung `.env` đầy đủ (xem `.env.example` trong repo để có danh sách mới nhất):

```env
# ── PostgreSQL tự host (Bước 0) ──
DATABASE_URL=postgresql://dhcb_app:mat-khau-that@localhost:5432/dhcb

# ── Auth tự viết (Bearer token) — Google OAuth Client ID, CẢ 2 biến CÙNG giá trị ──
GOOGLE_CLIENT_ID=xxxxxxxxxx.apps.googleusercontent.com
VITE_GOOGLE_CLIENT_ID=xxxxxxxxxx.apps.googleusercontent.com

# ── AI + TTS ──
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_TTS_API_KEY=AIza...
# (Tùy chọn) nhiều key TTS xoay vòng để tránh hết quota — xem .env.example
# GOOGLE_TTS_API_KEYS=AIza...key1,AIza...key2

# ── Mã hóa audio cache (bắt buộc — 32 byte base64) ──
# Tạo key: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# ⚠️ Sau khi tạo xong KHÔNG ĐỔI — đổi key thì toàn bộ audio cache cũ giải mã thất bại
TTS_ENCRYPTION_MASTER_KEY=...

# ── Bảo mật: chỉ cho domain thật gọi API ──
ALLOWED_ORIGINS=https://donghanhcungban.org,https://www.donghanhcungban.org,https://en-vi.donghanhcungban.org,https://donghanhcungban.com,https://www.donghanhcungban.com,https://en-vi.donghanhcungban.com

# ── Domain app ──
EN_VI_HOSTNAME=en-vi.donghanhcungban.org,en-vi.donghanhcungban.com
VITE_ENGLISH_APP_URL=https://en-vi.donghanhcungban.org
VITE_SITE_URL=https://en-vi.donghanhcungban.org

# ── Lưu audio TTS — local (mặc định, ổ đĩa VPS) hoặc r2 (Cloudflare R2) ──
STORAGE_DRIVER=local
UPLOADS_DIR=/var/www/dhcb/uploads

# ── Cổng app ──
PORT=3001

# ── Redis local (Bước 3b) — rate limit dùng chung khi PM2 chạy nhiều tiến trình ──
REDIS_URL=redis://:mat-khau-redis-that-cua-ban@127.0.0.1:6379
```

> **Thiếu `TTS_ENCRYPTION_MASTER_KEY`** → audio cache mã hóa/giải mã thất bại, app fallback giọng trình duyệt.
> **Thiếu `DATABASE_URL`** → app không kết nối được database, mọi request lỗi 500.
> **Không khai báo `ALLOWED_ORIGINS`** dùng danh sách mặc định ở production; khai báo chuỗi rỗng
> sẽ chặn origin trình duyệt. Dev cookie/mutation chỉ nhận localhost hoặc allowlist tường minh.
> Xem đầy đủ mọi biến (kể cả tùy chọn) tại `.env.example`.

```bash
npm install
npm run build
```

> `npm run build` giờ gồm cả `build:server` (biên dịch `server.ts` + `api/**/*.ts` sang
> `dist-server/` — xem `tsconfig.server.json`). PM2 chạy thẳng `dist-server/server.js`,
> KHÔNG còn qua loader `tsx` — đây là điều kiện để cluster mode chạy được (xem comment
> trong `ecosystem.config.cjs`, mục 2026-07-25). **Luôn chạy `npm run build` trước mỗi
> `pm2 start`/`pm2 reload`**, nếu không PM2 sẽ chạy JS cũ (chưa có thay đổi mới nhất).

> **Rate limit production:** `REDIS_URL` ở trên (Bước 3b) bắt buộc kể cả khi chỉ có một
> tiến trình. Redis thiếu/đang kết nối/lỗi thì request có rate limit bị từ chối, không dùng Map
> cục bộ để vượt hạn mức toàn cụm. Kiểm tra PING trước khi release.
>
> **Quyền admin:** đặt `ADMIN_USER_IDS` bằng UUID của tài khoản đã xác minh qua kênh quản trị
> tin cậy. `ADMIN_EMAILS` không còn cấp quyền. Cấu hình `ALLOWED_ORIGINS` chính xác cho mọi
> frontend cần dùng cookie; xem [runbook bảo mật 2026-09-27](security-rollout-2026-09-27.md).

---

## Bước 5 — Cấu hình `ecosystem.config.cjs` (PM2)

```bash
nano ecosystem.config.cjs
```

File này đã có sẵn trong repo — dùng **cluster mode** (`instances: 'max'`, PM2 tự fork
1 tiến trình / CPU core) để tận dụng nhiều core. Port mặc định 3001 — đổi trong
`env.PORT` nếu cổng đã bị app khác dùng.

> Cluster mode từng bị rollback về fork mode ngày 2026-07-20 vì loader `tsx` không tương
> thích Node `cluster` module (worker crash im lặng) — đã gỡ nguyên nhân bằng bước biên
> dịch ở trên (`build:server`). **Lần đầu bật lại cluster mode trên VPS, theo dõi kỹ
> `pm2 logs` + `pm2 status` sau `pm2 start`/`pm2 reload`** — nếu thấy tiến trình
> "errored"/khởi động lại liên tục, rollback ngay về fork mode
> (`instances: 1, exec_mode: 'fork'`) và báo lại, đừng để service down.

Lưu ý: cluster mode chạy bằng Node của chính PM2 (không có trường `interpreter`) —
PM2 phải được cài bằng Node ≥ 22 (VPS này: Node hệ thống v22, `/usr/bin/node`).

Kiểm tra Node mà PM2 dùng:

```bash
pm2 info dhcb | grep -i 'node.js version'
```

---

## Bước 6 — Chạy app với PM2

```bash
pm2 start ecosystem.config.cjs

pm2 status   # cột "status" phải là "online"

pm2 logs dhcb   # log realtime (Ctrl+C để thoát)

# Tự khởi động khi VPS reboot
pm2 startup   # chạy lệnh sudo nó in ra
pm2 save

# Kiểm tra app sống
curl http://localhost:3001/api/health
# Kết quả: {"status":"ok","uptime":...}
```

---

## Bước 7 — Nginx reverse proxy + HTTPS

### 7a. Tạo config Nginx

File config chuẩn đã có sẵn trong repo tại `nginx/en-vi.conf` (đọc file đó để biết chi tiết:
`/js/`, `/assets/` được serve thẳng từ `dist/` không qua Express để giảm tải; `/uploads/` serve
file audio TTS; `/api/` và phần còn lại proxy về Express port 3001; có sẵn dòng `include` cho
Cloudflare real-IP — xem `docs/cloudflare-setup.md` nếu dùng). Copy lên VPS:

```bash
# Từ thư mục dự án trên VPS
sudo cp nginx/en-vi.conf /etc/nginx/sites-available/en-vi
sudo ln -s /etc/nginx/sites-available/en-vi /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 7a.1. Redirect URL cũ của Góc học tập (P1-9c)

Sau khi deploy bản có URL chuẩn mới, thêm các luật sau vào **block HTTPS phục vụ app** trong
`/etc/nginx/sites-available/en-vi`, đặt trước `location /`. Đây là redirect SEO tại Nginx cho
các URL đã được phát hành; Express vẫn giữ redirect tương thích khi Nginx chưa được cập nhật.
Không đổi hostname và không đặt luật này cho `/api/`.

```nginx
# Lập trình: giữ toàn bộ phần đuôi bài/khoá và query string.
location = /lap-trinh {
    return 301 https://$host/goc-hoc-tap/programming$is_args$args;
}
location = /lap-trinh/ {
    return 301 https://$host/goc-hoc-tap/programming$is_args$args;
}
location ~ ^/lap-trinh/(.*)$ {
    return 301 https://$host/goc-hoc-tap/programming/$1$is_args$args;
}

# Tiếng Anh: các trang gốc đã phát hành.
location = /lo-trinh-hoc { return 301 https://$host/goc-hoc-tap/english/lo-trinh$is_args$args; }
location = /bai-hoc { return 301 https://$host/goc-hoc-tap/english/bai-hoc$is_args$args; }
location = /tro-truyen { return 301 https://$host/goc-hoc-tap/english/tro-truyen$is_args$args; }
location = /luyen-noi { return 301 https://$host/goc-hoc-tap/english/luyen-noi$is_args$args; }
location = /luyen-viet { return 301 https://$host/goc-hoc-tap/english/luyen-viet$is_args$args; }
location = /luyen-nghe { return 301 https://$host/goc-hoc-tap/english/luyen-nghe$is_args$args; }
location = /tu-dien { return 301 https://$host/goc-hoc-tap/english/tu-dien$is_args$args; }
location = /tu-vung { return 301 https://$host/goc-hoc-tap/english/tu-dien$is_args$args; }
location = /cau-thong-dung { return 301 https://$host/goc-hoc-tap/english/cau-thong-dung$is_args$args; }
location = /truyen-song-ngu { return 301 https://$host/goc-hoc-tap/english/truyen$is_args$args; }
location = /so-tay-loi-sai { return 301 https://$host/goc-hoc-tap/english/so-tay-loi-sai$is_args$args; }
location = /on-thi { return 301 https://$host/goc-hoc-tap/english/on-thi$is_args$args; }
location = /thu-thach { return 301 https://$host/goc-hoc-tap/english/thu-thach$is_args$args; }
```

Kiểm tra trước khi reload và xác nhận cả URL gốc lẫn URL có phần đuôi:

```bash
sudo nginx -t
sudo systemctl reload nginx
curl -sS -o /dev/null -D - https://www.donghanhcungban.org/lap-trinh | head
curl -sS -o /dev/null -D - https://www.donghanhcungban.org/lap-trinh/bai-hoc/demo | head
# Cả hai phải trả HTTP/2 301 và Location bắt đầu bằng /goc-hoc-tap/programming.
curl -sS -o /dev/null -D - 'https://www.donghanhcungban.org/lo-trinh-hoc?utm_source=old' | head
# Phải trả 301 tới /goc-hoc-tap/english/lo-trinh và giữ query utm_source.
```

Đây là bước vận hành thủ công trên VPS; không chạy `nginx` hoặc reload production từ phiên AI.

### 7b. Cài HTTPS miễn phí (Let's Encrypt)

```bash
sudo apt install -y certbot python3-certbot-nginx

sudo certbot --nginx -d en-vi.donghanhcungban.com

# Kiểm tra tự gia hạn
sudo certbot renew --dry-run
```

**Tên miền con chạy code `run.donghanhcungban.org` (2026-10-10):** chứng chỉ phải phủ thêm host
này (block 4 trong `nginx/en-vi.conf`) — `sudo certbot --nginx -d run.donghanhcungban.org --expand`.
Thứ tự đầy đủ (DNS trước, rồi chứng chỉ, rồi nạp Nginx) + cách kiểm: `docs/cloudflare-setup.md`
Bước 7.

**⚠️ Lưu ý:** Certbot sẽ tự sửa file Nginx để thêm SSL certificate, nhưng sẽ **bỏ đi** `http2` từ dòng `listen`. Sau khi Certbot chạy xong, phải thêm lại `http2`:

```bash
# Sau certbot, edit file lại
sudo nano /etc/nginx/sites-available/en-vi

# Tìm dòng: listen 443 ssl;
# Sửa thành: listen 443 ssl http2;
```

Kiểm tra + reload:

```bash
sudo nginx -t && sudo systemctl reload nginx
curl https://en-vi.donghanhcungban.com/api/health
```

### 7c. Kiểm tra HTTP/2 đã bật

```bash
# Cách 1: dùng curl
curl -I --http2 https://en-vi.donghanhcungban.com
# Kết quả phải có: HTTP/2 200

# Cách 2: dùng h2load (cài: sudo apt install nghttp2)
h2load -n 100 -c 10 https://en-vi.donghanhcungban.com

# Cách 3: kiểm tra online
# Truy cập: https://www.webpagetest.org/ → nhập domain → xem Protocol
```

**Lợi ích HTTP/2:**

- ✅ Multiplexing: gửi nhiều request cùng lúc (không chờ tuần tự)
- ✅ Nén header: giảm ~30% kích thước request/response
- ✅ Server push: đẩy asset trước khi client request (tùy chọn)
- ✅ Phù hợp hơn với nhiều file nhỏ (JS, CSS, hình ảnh)

---

## Bước 8 — Pre-cache audio (khuyên chạy 1 lần sau deploy)

Chạy trước để người dùng đầu tiên đã có audio ngay, không phải chờ generate:

```bash
cd /var/www/dhcb

# Cache phát âm từ điển (~8800 từ × 2 giọng nam/nữ)
npm run seed:pronunciation

# Pre-cache câu mẫu luyện nói (~1677 câu × 2 ngôn ngữ × 2 giọng = 6708 file)
BASE_URL=https://en-vi.donghanhcungban.com npm run prefetch:tts-patterns
```

> Hai script này tự bỏ qua file đã có — **chạy lại an toàn**.
> Nếu cần tạo lại toàn bộ (vd. cache cũ bị hỏng): thêm `-- --force` vào cuối.

---

## Cập nhật code mới (deploy lại)

> Có 2 cách: **tự động** (GitHub Actions, chạy sau khi CI pass trên `main` — xem
> `docs/DEPLOY.md`, cũng chạy migration) hoặc **thủ công bằng `scripts/deploy.sh`** mô tả
> dưới đây (cùng 1 script — `deploy.yml` cũng gọi thẳng file này, không còn 2 bản trùng
> lặp như trước).

**Cách khuyên dùng khi có migration mới: chạy `bash scripts/deploy.sh`**. Script này tự làm
hết: pull code → dọn `dist`/`public/data` cũ → cài thư viện → **tự động chạy mọi migration
Postgres tự host còn thiếu** (`npm run migrate:pg`, dừng deploy ngay nếu migration lỗi) →
build → reload PM2 kèm nạp lại `.env` (`scripts/pm2-reload.sh`, có vài giây downtime — xem
ghi chú fork mode trong `ecosystem.config.cjs`).

```bash
cd /var/www/dhcb   # hoặc đường dẫn thật trên VPS của bạn
bash scripts/deploy.sh
```

> ⚠️ **Cần có `DATABASE_URL` trong `.env`** (xem Bước 0 + Bước 4 phía trên). Script tự tạo
> bảng theo dõi `_schema_migrations` ở lần chạy đầu tiên. Xem chi tiết + trạng thái từng
> migration tại `postgres/migrations/README.md`.

<details>
<summary>Deploy thủ công từng bước (không dùng <code>scripts/deploy.sh</code>)</summary>

```bash
cd /var/www/dhcb
git pull origin main
npm install        # chỉ cần nếu package.json đổi
npm run migrate:pg # chạy migration Postgres tự host còn thiếu (cần DATABASE_URL trong .env)
npm run build      # chỉ cần nếu code frontend thay đổi
bash scripts/pm2-reload.sh   # reload + health check
```

</details>

---

## Chạy chung với app khác trên cùng VPS

VPS này đang có 2 app PM2:

- **`xboss`** (id 0) — Next.js, port 3000, interpreter riêng
- **`dhcb`** — Express, port 3001, cluster mode (Node của PM2, hệ thống v22)

Mỗi app có `PORT` riêng trong `ecosystem.config.cjs` của mình → không xung đột.

---

## Health check

```bash
curl https://en-vi.donghanhcungban.com/api/health
# {"status":"ok","uptime":123.4,"time":"2026-06-21T..."}
```

---

## Kiểm tra trạng thái tính năng (Admin — tự động 2 lần/ngày)

Trang `/admin` tab "Sử dụng, chi phí & Vận hành" có mục "Trạng thái tính năng": kiểm tra
CSDL, AI hội thoại (Anthropic/Gemini/Groq), STT (Groq/OpenAI), TTS (Google Cloud), lưu trữ R2,
thanh toán SePay còn phản hồi không — bấm "Kiểm tra thủ công" bất kỳ lúc nào, hoặc để crontab
VPS tự gọi 2 lần/ngày qua `POST /api/admin-feature-status` (header `x-cron-key` khớp
`FEATURE_STATUS_CRON_KEY` trong `.env`, không cần đăng nhập admin).

Thêm crontab (2 lần/ngày, 7h và 19h giờ Việt Nam = 0h và 12h UTC — đổi giờ nếu VPS đặt timezone
khác UTC, kiểm tra bằng `timedatectl`):

```bash
crontab -e
```

Thêm dòng (khoá đọc từ `/root/.dhcb-cron-env` — xem Bước 2b, KHÔNG viết thẳng vào crontab):

```
0 0,12 * * * . /root/.dhcb-cron-env && curl -s -X POST -H "x-cron-key: $FEATURE_STATUS_CRON_KEY" https://en-vi.donghanhcungban.org/api/admin-feature-status >/dev/null 2>&1
```

---

## Cảnh báo sự cố qua thư

Ứng dụng tự kiểm mỗi 5 phút và gửi thư khi: AI chính bị từ chối khoá, hoặc lỗi kéo dài từ 30 phút, mọi AI hỏng, vượt
`AI_DAILY_BUDGET_USD`, hoặc bản sao lưu trên R2 quá cũ. **Không cần cron.** Mỗi sự cố có một thư khi bắt đầu, nhắc lại
tối đa mỗi 24 giờ khi còn lỗi mới, và một thư khi hồi phục. Sự cố hay tái phát thì thư hồi phục đến muộn hơn (chờ yên
2, 8 rồi 24 giờ thay vì 30 phút).

**Sửa xong thì dùng thử một lần.** Lỗi khoá hoặc hết số dư: thử tính năng AI nào cũng được, vì mọi tính năng dùng
chung một tài khoản. Lỗi khác (quyền, model): thử đúng tính năng ghi trong thư, ví dụ nhắn một câu cho Bạn Đồng
Hành; riêng mục Ưu đãi thì chờ lần chạy kế tiếp của nó. Thư hồi phục đến sau khoảng một giờ kể từ lượt lỗi cuối.
Thư "ĐÃ HỒI PHỤC: Toàn bộ AI" nghĩa là ít nhất một AI đã chạy lại, AI khác có thể vẫn lỗi.

**1. Kiểm bốn thứ trong `.env` trên máy chủ:**

| Biến                                                                            | Để làm gì                                                                                                                            |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`                                           | Gửi thư. Đã có nếu mã xác nhận email đang chạy (`docs/email-setup.md`).                                                              |
| `OPS_ALERT_EMAIL`                                                               | Địa chỉ nhận, nhiều địa chỉ cách nhau dấu phẩy. Bỏ trống thì gửi tới email tài khoản trong `ADMIN_USER_IDS`.                         |
| `AI_DAILY_BUDGET_USD`                                                           | Ngưỡng chi phí AI một ngày, ví dụ `5`. Bỏ trống thì không báo chi phí.                                                               |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BACKUP_BUCKET` | Xem ngày của bản sao lưu mới nhất (chỉ đọc danh sách). Thiếu, hoặc R2 lỗi quá 2 giờ, thì bạn nhận thư "KHÔNG KIỂM ĐƯỢC bản sao lưu". |

`BACKUP_MAX_AGE_HOURS` (tuỳ chọn, mặc định 36): bản sao cũ hơn số giờ này thì báo.

**2. Nạp lại ứng dụng rồi gửi một thư kiểm:**

```bash
cd /var/www/dhcb
npm run alert:test -- --dry-run   # xem sẽ gửi cho ai, không gửi
npm run alert:test                # gửi thật
```

Mở hộp thư, xem cả thư rác. Không thấy thư thì cảnh báo thật cũng sẽ không tới.

**3. Đợi khoảng 6 phút, mở `/admin-s`, mục "Trạng thái tính năng".** Phải thấy "Lần kiểm cuối" là vài phút trước. Thấy
"Bộ tự kiểm không chạy" thì xem `pm2 logs dhcb --err` tìm dòng `[ops-alert]` và kiểm migration `0101` đã áp chưa.

**Giới hạn:** cả máy chủ, PostgreSQL hoặc đường gửi thư chết thì sẽ không có thư. Sự cố "Toàn bộ AI" có thể còn mở dù
vẫn có nơi trả lời được, khi một nhóm model của Claude hỏng mà AI dự phòng cũng hỏng: xem thư "AI chính" để biết nhóm. Dòng crontab ở mục trên chỉ để lưu
lịch sử kiểm tra, không gửi thư; thiếu nó thì cảnh báo vẫn chạy.

---

## Theo dõi dung lượng audio

```bash
du -sh /var/www/dhcb/uploads/          # tổng
du -sh /var/www/dhcb/uploads/*/        # theo thư mục con
ls uploads/tts-cache/en-US/female/ | wc -l      # đếm file đã cache
df -h                                            # ổ cứng tổng thể
```

---

## Dọn cache TTS thừa (audio không còn từ/dòng nào dùng)

Audio cache (bảng `tts_cache`) không tự hết hạn theo thời gian — CHỈ xoá khi câu đó không còn
nằm trong bất kỳ từ vựng/bài học/cụm từ nào của app nữa (vd. xoá bớt nội dung, đổi giọng), KHÔNG
xoá theo "lâu không ai nghe" (nội dung đang dùng phải giữ vô thời hạn). Dùng
`npm run seed:all -- --verify --clean-orphans --yes` — đối chiếu 2 chiều với dữ liệu thật rồi
mới xoá, xem chi tiết `docs/seed-guide.md` mục dọn dẹp orphan.

## Backup

Audio cache **có thể tạo lại** bằng script seed (chỉ tốn thêm Google TTS quota).
Dữ liệu quan trọng (tài khoản, lịch sử học) nằm trên **PostgreSQL tự host** — cron
`pg_dump` hàng ngày đã thiết lập theo `docs/setup-postgresql-vps.md` mục 7 (Postgres
tự host không có backup tự động như Supabase, tự chịu trách nhiệm backup).

```bash
# Backup uploads thủ công
tar -czf ~/backup-uploads-$(date +%Y%m%d).tar.gz /var/www/dhcb/uploads/

# Tự động hàng tuần (Chủ Nhật 2h sáng)
crontab -e
# 0 2 * * 0 tar -czf ~/backup-uploads-$(date +\%Y\%m\%d).tar.gz /var/www/dhcb/uploads/
```

---

## User sandbox chấm bài Lập trình (ADR-0007)

Server chạy PM2 bằng **root** (xem `scripts/deploy.sh`) — nếu không cấu hình biến
`PROGRAMMING_SANDBOX_USER`, code học viên nộp bài Lập trình bậc P1–P4 (Python) vẫn được chấm lại
đúng ở tiến trình con, nhưng tiến trình đó chạy bằng root (chỉ còn lớp allowlist + timeout bảo
vệ, thiếu lớp "user hệ thống riêng"). Chạy MỘT LẦN để bật thêm lớp này:

```bash
cd /var/www/dhcb
bash scripts/setup-programming-sandbox-user.sh   # tạo user, tự kiểm sudo/unshare --net
```

Sau đó thêm vào `.env` rồi nạp lại PM2 (script tự in đúng 2 dòng này ở cuối, đây là chép lại):

```bash
echo "PROGRAMMING_SANDBOX_USER=dhcb-sandbox" >> .env
pm2 restart dhcb --update-env
```

Kiểm tra đã ăn: `pm2 logs dhcb --lines 50 | grep -i sandbox` không thấy dòng cảnh báo "không tra
được uid/gid" nào — có nghĩa là mọi lượt chấm bài Lập trình sau đó chạy dưới user riêng, không
phải root. Xem `packages/subject-programming/completionSandboxServer.ts` và
`docs/adr/0007-completion-evidence-sandbox-lap-trinh.md` để biết đủ 3 lớp bảo vệ.

---

## Xử lý sự cố thường gặp

### App không start

```bash
pm2 logs dhcb --lines 50
```

Hay gặp: PM2 chạy bằng Node < 22 (cluster mode dùng Node của chính PM2) — kiểm tra:

```bash
pm2 info dhcb | grep -i 'node.js version'   # phải >= 22
which node   # Node hệ thống, nơi PM2 được cài
```

### Nginx 502 Bad Gateway

Express chưa chạy hoặc sai port.

```bash
pm2 status
curl http://localhost:3001/api/health
```

Nếu app không trả lời, kiểm tra port trong `.env` (`PORT=3001`) và `ecosystem.config.cjs`.

### Đăng nhập lỗi / không gọi được API

```bash
# Kiểm tra đủ key chưa
grep -E "^(DATABASE_URL|GOOGLE_CLIENT_ID|ANTHROPIC|GOOGLE_TTS|TTS_ENCRYPTION|ALLOWED_ORIGINS)" .env

# Reload sau khi sửa .env
pm2 reload ecosystem.config.cjs --update-env
```

Hay gặp: `ALLOWED_ORIGINS` không có domain của bạn → bị chặn CORS. `DATABASE_URL` sai/DB
chưa chạy → mọi request lỗi 500 (`pm2 logs dhcb` sẽ thấy lỗi kết nối Postgres).

### Audio không phát / fallback về giọng trình duyệt

```bash
# Kiểm tra file audio đã có chưa
ls /var/www/dhcb/uploads/tts-cache/en-US/female/ | head

# Kiểm tra Nginx phục vụ được không
curl -I https://en-vi.donghanhcungban.com/uploads/tts-cache/en-US/female/<tên-file>.mp3
```

Hay gặp: `TTS_ENCRYPTION_MASTER_KEY` bị đổi → giải mã thất bại. Key phải giống nhau từ lúc tạo đến khi dùng.

### Gia hạn SSL thủ công

```bash
sudo certbot renew && sudo systemctl reload nginx
```

---

## SSH nhanh — tự vào thẳng thư mục app

Để mỗi lần SSH tự nhảy vào `/var/www/dhcb` (khỏi gõ `cd` lại), thêm
**trên máy cá nhân** của bạn vào file `~/.ssh/config`
(Windows: `C:\Users\<tên-bạn>\.ssh\config`):

```ssh-config
# Host trơn — dùng vào VPS bình thường + chạy lệnh lẻ
Host vps
    HostName <ip-may-chu>
    User <user>
    IdentityFile ~/.ssh/id_ed25519

# Host tự cd vào thư mục app khi đăng nhập tương tác
Host dhcb
    HostName <ip-may-chu>
    User <user>
    IdentityFile ~/.ssh/id_ed25519
    RequestTTY yes
    RemoteCommand cd /var/www/dhcb && exec $SHELL -l
```

Cách dùng:

```bash
ssh dhcb                             # → vào thẳng /var/www/dhcb
ssh vps                              # → vào VPS như cũ (thư mục home)
ssh vps "pm2 logs dhcb"     # → chạy lệnh lẻ trên VPS
```

> ⚠️ Host có `RemoteCommand` (ở đây là `app`) **không** chạy được lệnh lẻ kiểu
> `ssh app "lệnh"` (sẽ báo xung đột lệnh). Vì vậy giữ thêm host trơn `xboss`
> để chạy lệnh nhanh. Đổi `User`/`IdentityFile` cho khớp nếu bạn đăng nhập
> bằng user hoặc khóa khác.

---

## Tóm tắt lệnh hay dùng

```bash
pm2 status                                # trạng thái tất cả app
pm2 logs dhcb                    # log realtime
pm2 reload ecosystem.config.cjs          # restart không downtime
pm2 restart dhcb --update-env   # restart + nạp lại .env
sudo nginx -t && sudo systemctl reload nginx   # reload Nginx sau khi sửa config

# Deploy nhanh
~/deploy-dhcb.sh

# Kiểm tra
curl https://en-vi.donghanhcungban.com/api/health

# Audio cache
du -sh /var/www/dhcb/uploads/
BASE_URL=https://en-vi.donghanhcungban.com npm run prefetch:tts-patterns -- --force
```

---

## GĐ2 (kế hoạch scale 50k concurrent): tách Postgres/Redis ra VPS riêng

> Xem bối cảnh đầy đủ: `docs/research/kien-truc-va-ha-tang.md (mục [4])` (mục 4.1/5.1/5.2) +
> `docs/research/dac-ta-gd2-scale-50k.md`. Bắt buộc phải làm TRƯỚC khi traffic thật tăng cao:
> VPS app hiện tại là **3 vCPU / 3GB RAM** (nâng 2026-08-21 — con số "1 vCPU" trong log deploy
> 2026-07-25 đã lỗi thời), đủ chạy 3 instance PM2 nhưng vẫn KHÔNG đủ chỗ cho Postgres/Redis
> nặng chạy chung.
>
> ⚠️ Đây là **việc phải làm TAY** (mua máy, SSH, không tự động hoá được qua CI) — làm cẩn thận
> từng bước, đừng xoá dữ liệu cũ cho tới khi xác nhận máy mới chạy ổn định.

### Bước 1 — Tạo VPS Postgres/Redis mới

Khuyến nghị (trong ngân sách $2.000/tháng đã chốt, xem đánh giá mục 4.1 kế hoạch scale): VPS cỡ
trung 4 vCPU / 8GB RAM ở nhà cung cấp giá rẻ (Hetzner CX-series, Vultr, DigitalOcean) —
**tách hẳn khỏi VPS app hiện tại** (đang dùng chung với app "xboss").

### Bước 2 — Cài PostgreSQL + PgBouncer trên máy mới

```bash
sudo apt update
sudo apt install -y postgresql postgresql-contrib pgbouncer
sudo systemctl enable --now postgresql pgbouncer
```

Tạo database + user (đổi tên/mật khẩu thật, không dùng giá trị mẫu):

```bash
sudo -u postgres psql -c "create database dhcb;"
sudo -u postgres psql -c "create user tutor_app with encrypted password 'ĐỔI-MẬT-KHẨU-THẬT';"
sudo -u postgres psql -c "grant all privileges on database dhcb to tutor_app;"
```

Chạy schema + migration (từ máy có repo, trỏ `DATABASE_URL` tạm thời vào máy mới):

```bash
DATABASE_URL="postgresql://tutor_app:MẬT-KHẨU@<ip-vps-db>:5432/dhcb" \
  npm run migrate:pg
```

### Bước 3 — Cấu hình PgBouncer

Copy `postgres/pgbouncer.ini.example` (trong repo) thành `/etc/pgbouncer/pgbouncer.ini` trên máy
mới, điền đúng host/dbname thật (đọc kỹ comment trong file — giải thích từng tham số). Tạo
`/etc/pgbouncer/userlist.txt` theo định dạng PgBouncer (`"user" "md5hash"`), khớp user/password
đã tạo ở Bước 2.

```bash
sudo systemctl restart pgbouncer
```

### Bước 4 — Cài Redis trên cùng máy (hoặc máy riêng nếu tải cao)

```bash
sudo apt install -y redis-server
sudo systemctl enable --now redis-server
```

Đặt mật khẩu Redis (`requirepass` trong `/etc/redis/redis.conf`) — bắt buộc vì máy này sẽ mở
cổng cho VPS app kết nối từ xa.

### Bước 5 — Firewall: CHỈ cho phép IP VPS app

```bash
sudo ufw allow from <ip-vps-app> to any port 6432   # PgBouncer
sudo ufw allow from <ip-vps-app> to any port 6379   # Redis
sudo ufw enable
```

**TUYỆT ĐỐI không mở public 5432/6432/6379 ra Internet** — chỉ whitelist đúng IP VPS app.

### Bước 6 — Chuyển VPS app sang dùng máy mới

Trên VPS app, sửa `.env`:

```bash
DATABASE_URL=postgresql://tutor_app:MẬT-KHẨU@<ip-vps-db>:6432/dhcb
REDIS_URL=redis://:MẬT-KHẨU-REDIS@<ip-vps-db>:6379
PG_POOL_MAX=20   # khớp default_pool_size trong pgbouncer.ini — xem comment file mẫu
```

Reload app:

```bash
bash scripts/pm2-reload.sh
curl http://localhost:3001/api/health
```

Thử 1 luồng thật (đăng nhập, tra từ điển, chat) trước khi coi bước này xong.

### Rollback nếu có sự cố

Đổi `DATABASE_URL`/`REDIS_URL` trong `.env` VPS app về giá trị CŨ (Postgres/Redis local trên
VPS app hiện tại) rồi `bash scripts/pm2-reload.sh` lại — **KHÔNG xoá Postgres/Redis local cũ**
cho tới khi xác nhận máy mới chạy ổn định qua vài ngày traffic thật.
