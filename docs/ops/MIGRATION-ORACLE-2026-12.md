# Bàn giao: chuyển server dhcb sang Oracle Cloud + sao lưu R2

> Ghi ngày 2026-12-13 từ một phiên làm việc về mất SSH. Đây là **bàn giao trạng thái**, không phải
> runbook: các bước chạy lệnh nằm ở [`docs/runbook-dung-vps-moi-tu-dau.md`](../runbook-dung-vps-moi-tu-dau.md)
> (dựng VPS mới + khôi phục từ R2). Chỉ ghi ở đây phần **khác** với runbook và việc còn treo.
>
> Mức chắc chắn: mục "Đã kiểm" là kết quả lệnh/kiểm tra thật trong phiên; mục "Chủ báo" là lời
> chủ dự án, chưa có bằng chứng máy; "Chưa biết" là cần xác minh.

## Cập nhật 2026-12-14 — máy mới thật sự

**Đã kiểm bằng SSH.** Máy production mới **không** phải `152.69.208.232` (Ubuntu, user `ubuntu`) ở các mục dưới,
mà là instance Oracle khác, alias SSH `4x24`:

| Mục                      | Giá trị                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| IP                       | `129.221.254.229`                                                                                    |
| Hệ điều hành / kiến trúc | Oracle Linux 9.8, `aarch64`, 4 CPU, 22 GiB RAM, đĩa 30G                                              |
| User                     | `opc` (dùng `dnf`, `firewalld`; không có `apt`/`ufw`)                                                |
| Dịch vụ                  | Node 24, PM2 (4 worker cluster), nginx, PostgreSQL, Redis, `fail2ban` đều chạy                       |
| `sshd`                   | `PasswordAuthentication no`, `PermitRootLogin no`                                                    |
| Dữ liệu                  | DB `dhcb` 402 MB, 62 bảng, 100 migration đã áp dụng, `users` 104 dòng                                |
| Sao lưu                  | cron 03:05 UTC: dump PostgreSQL, `.env` mã hoá, cấu hình hệ thống lên R2; bản dump 2026-12-14 hợp lệ |
| Deploy tự động           | GitHub Actions deploy thành công lên máy này từ 2026-12-14 (khoá deploy riêng)                       |

Cổng 22/80/443 của `152.69.208.232` và VPS cũ `103.118.29.58` đều không kết nối được từ ngoài ngày 2026-12-14.
Phần "Việc còn lại" bên dưới là kế hoạch ban đầu cho máy Ubuntu; mục nào đã làm xong trên `4x24` thì coi như xong.
Trước khi xoá máy cũ: xác nhận trên console nhà cung cấp đúng instance cần xoá (không xoá `4x24`).

## 1. Mục tiêu

Chuyển ứng dụng và dữ liệu từ VPS cũ (`103.118.29.58`) sang máy Oracle Cloud mới, có sao lưu hằng
ngày lên Cloudflare R2. Server cũ giữ nguyên chạy đến khi máy mới được kiểm tra xong.

## 2. VPS cũ — đã kiểm 2026-12-13

| Mục                                | Giá trị                                                                                                        |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Hệ điều hành                       | Ubuntu 24.04.4 LTS                                                                                             |
| Đĩa `/`                            | 30G, dùng 18G (`/var` 6.7G, `/usr` 3.2G, `/root` 1.7G)                                                         |
| Dịch vụ chạy                       | nginx (80/443), PM2 (ứng dụng nghe `*:3001`), PostgreSQL 16 (`127.0.0.1:5432`), Redis (`127.0.0.1:6379`), cron |
| Firewall `ufw`                     | bật, chặn vào mặc định; cho phép 22, 80, 443                                                                   |
| Cổng 3001, 5432, 6379 từ bên ngoài | **đóng** (`Test-NetConnection` từ Windows, `TcpTestSucceeded: False`)                                          |
| Thư mục ứng dụng                   | `/var/www/dhcb`                                                                                                |

Lưu ý: cổng 3001 nghe trên mọi giao diện. `ufw` đang chặn nên chưa lộ ra ngoài; nên cho ứng dụng
nghe `127.0.0.1` sau khi chuyển xong để không phụ thuộc firewall.

CSP của ứng dụng cho phép `frame-src https://run.donghanhcungban.org`: dịch vụ đó **không nằm
trong nginx của VPS này** (không có `server_name` tương ứng), nên không thuộc phạm vi chuyển.

### Kiểm kê bổ sung — đã kiểm 2026-12-13 (không ghi giá trị bí mật)

| Mục                 | Kết quả                                                                                                                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PM2                 | 3 worker cluster `dhcb`, Node v24.22.3, `pm2-logrotate`                                                                                                                                      |
| PostgreSQL          | database `dhcb`; `.env` dùng role `tutor_app`; role `dhcb_app` cũng tồn tại (chưa rõ nó sở hữu gì)                                                                                           |
| Redis               | `appendonly no`, không cấu hình `save`: chỉ là cache/rate-limit, không cần chuyển dữ liệu                                                                                                    |
| Uploads             | `STORAGE_DRIVER=r2`: không có tệp cục bộ cần chép                                                                                                                                            |
| nginx `server_name` | `donghanhcungban.org/.com`, `www.`, `en-vi.` (`.org` và `.com`), `hub.`, `hoc-tap.`; có `certbot` trong `/etc/cron.d`                                                                        |
| Cron                | `backup:r2` 3:05 (khai báo **hai lần**), `backup:env` 3:10, mục "sao lưu cấu hình hệ thống" 3:15 **chỉ có chú thích, không có lệnh**, và một lệnh gọi `/api/admin-feature-status` lúc 0h/12h |

Lưu ý: `crontab` ở VPS cũ chứa `ENV_BACKUP_PASSPHRASE` và khoá cron dạng rõ; hai giá trị này đã bị
dán vào một phiên chat nên **phải đổi** khi dựng máy mới.

## 3. Bảo mật SSH — đã xảy ra

- Mất khoá SSH cũ; vào lại bằng console của nhà cung cấp, rồi thêm khoá mới `id_ed25519_dhcb`
  (tạo trên Windows, `C:\Users\liend\.ssh\`).
- **Đã kiểm:** `lastb` cho thấy server bị dò mật khẩu root liên tục từ nhiều IP lạ; `last` không có
  đăng nhập thành công từ các IP đó. `authorized_keys` có 3 khoá; chủ xác nhận cả ba là của mình.
- **Chủ báo:** đã tạo `/etc/ssh/sshd_config.d/10-hardening.conf` (`PasswordAuthentication no`,
  `PermitRootLogin prohibit-password`) và vào lại được bằng khoá. Chưa kiểm bằng
  `sshd -T`. `fail2ban` **chưa xác nhận** đã cài.
- Còn treo: 188 bản cập nhật hệ thống chưa áp dụng (126 bản bảo mật). Máy khởi động lại lúc
  2026-12-12 23:30 sau 39 ngày chạy liên tục.

## 4. Máy Oracle mới

| Mục                | Giá trị                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Cấu hình           | **Đã kiểm 2026-12-13:** 2 CPU (`nproc`), 11 GiB RAM dùng được, đĩa 193G (dùng 1.8G), không swap, Ubuntu **24.04.5 LTS** |
| Trạng thái         | đã đăng nhập được bằng user `ubuntu`, chưa cài gì                                                                       |
| Kiến trúc          | **Đã kiểm:** `aarch64` (ARM64), khác VPS cũ (`x86_64`)                                                                  |
| Tài khoản mặc định | `ubuntu` (không phải `root`), dùng khoá chọn lúc tạo máy                                                                |
| IP                 | `152.69.208.232` (lúc kiểm; chưa chắc là IP dành riêng — nên đổi sang reserved IP trong console Oracle)                 |
| Gói trong kho apt  | PostgreSQL 16 (`16+257build1.1`), Redis 7.0.15, Nginx 1.24.0 — cùng phiên bản với VPS cũ                                |
| Firewall trong máy | `iptables` chỉ cho vào cổng 22 (rồi `REJECT`); `ufw` **chưa cài**                                                       |

Khác biệt so với runbook cần xử lý:

1. Nếu ARM64: không chép `node_modules`; chạy `npm ci` trên máy mới để biên dịch lại gói có phần
   native. PostgreSQL chuyển bằng dump/restore, không chép thư mục dữ liệu thô.
2. PostgreSQL trong kho Ubuntu 24.04 là bản 16, trùng VPS cũ nên không lệch phiên bản khi
   khôi phục dump. Node 24 không có trong kho Ubuntu: cài từ NodeSource (có bản arm64).
3. Oracle có hai lớp firewall: Security List / NSG của VCN **và** `iptables` trong máy (ảnh Ubuntu
   của Oracle thường chặn mọi thứ ngoài cổng 22). Phải mở 80/443 ở cả hai.
4. Dùng `sudo` với user `ubuntu`; đăng nhập root bằng SSH sẽ không có sẵn.
5. Runbook hiện viết cho VPS x86 và có thể chưa nói đến Redis: kiểm tra Redis có giữ dữ liệu cần
   chuyển (phiên, hàng đợi) hay chỉ là cache.

## 5. Sao lưu R2

**Chủ báo:** bucket R2 đã tạo, sao lưu hằng ngày chạy, khôi phục thử thành công. **Chưa biết**:
công cụ dùng, chạy ở máy nào, phạm vi (dump PostgreSQL, `.env` mã hoá, thư mục uploads, cấu hình
nginx). Đối chiếu với Bước 10 của runbook (`R2_BACKUP_BUCKET`, `ENV_BACKUP_PASSPHRASE`) trước khi
tin bản sao lưu là đủ để dựng lại.

## 6. Việc còn lại

- [ ] Đăng nhập máy Oracle (`ssh -i <khoá Oracle> ubuntu@<IP>`), thêm khoá `dhcb`, chạy kiểm tra
      nền: `uname -m`, `lsb_release -ds`, `free -h`, `apt policy postgresql nodejs redis-server nginx`,
      `sudo iptables -S`.
- [ ] Mở 80/443 ở VCN và `iptables`/`ufw` trên máy; đặt IP dành riêng.
- [ ] Kiểm kê VPS cũ phần còn thiếu: `pm2 list`, `node -v`, danh sách database và vai trò
      PostgreSQL, cấu hình lưu của Redis, `server_name` và chứng chỉ trong nginx, thư mục uploads
      (`STORAGE_DRIVER`), cron, và `run.donghanhcungban.org` chạy ở đâu.
- [ ] Xác nhận tên miền có đi qua Cloudflare không; nếu có thì đổi bản ghi A khi chuyển.
- [ ] Hạ TTL DNS (ví dụ 300 giây) ít nhất một ngày trước khi chuyển.
- [ ] Dựng máy mới theo runbook, khôi phục từ R2, chạy thử bằng staging; chuyển DNS; giữ VPS cũ
      ít nhất 7 ngày.
- [ ] Sau khi chuyển: cho ứng dụng nghe `127.0.0.1`; siết `sshd` và cài `fail2ban` trên máy mới;
      cập nhật IP trong `docs/DEPLOY.md`, `docs/ke-hoach-khoi-phuc-su-co-server.md` và runbook.

## 7. Quy tắc

Không ghi vào repo hay chat: mật khẩu, khoá riêng, `ENV_BACKUP_PASSPHRASE`, khoá truy cập R2,
nội dung `.env`. Repo này công khai.
