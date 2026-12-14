# 0725 · Deploy tự động: đổi VPS đích không cần sửa workflow

Deploy tự động lỗi `dial tcp ***:22: i/o timeout` từ 2026-12-13 (runner không tới được cổng 22
của `VPS_HOST`), đúng lúc chuyển server sang máy Oracle mới (`129.221.254.229`, Oracle Linux 9, ARM64, user `opc`).

- `deploy.yml`: cổng SSH và thư mục ứng dụng đọc từ repo variables `VPS_PORT` và `VPS_APP_DIR`,
  mặc định 22 và `/var/www/dhcb` nên hành vi cũ không đổi. Host, user, khoá và fingerprint vẫn
  là secrets; bước chặn khi thiếu fingerprint giữ nguyên.
- `scripts/deploy-safety.test.ts`: canh workflow không bị gắn cứng máy đích trở lại.
- `docs/DEPLOY.md`: mục chuyển deploy sang VPS khác (secrets, variables, điều kiện trên máy đích,
  firewall hai lớp của Oracle).

Không đổi secrets thì deploy vẫn đỏ như trước. Máy mới đã dựng sẵn (Node 24, PM2, nginx, PostgreSQL, Redis, fail2ban); việc còn lại là
cập nhật 4 secrets và xác nhận runner GitHub tới được cổng 22.
