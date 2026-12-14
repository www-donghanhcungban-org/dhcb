# 0725 · Deploy tự động: đổi VPS đích không cần sửa workflow

Deploy tự động lỗi `dial tcp ***:22: i/o timeout` từ 2026-12-13 (runner không tới được cổng 22
của `VPS_HOST`), đúng lúc chuyển server sang máy Oracle (ARM64, user `ubuntu`).

- `deploy.yml`: cổng SSH và thư mục ứng dụng đọc từ repo variables `VPS_PORT` và `VPS_APP_DIR`,
  mặc định 22 và `/var/www/dhcb` nên hành vi cũ không đổi. Host, user, khoá và fingerprint vẫn
  là secrets; bước chặn khi thiếu fingerprint giữ nguyên.
- `scripts/deploy-safety.test.ts`: canh workflow không bị gắn cứng máy đích trở lại.
- `docs/DEPLOY.md`: mục chuyển deploy sang VPS khác (secrets, variables, điều kiện trên máy đích,
  firewall hai lớp của Oracle).

Không đổi secrets thì deploy vẫn đỏ như trước. Việc còn lại nằm ở hạ tầng: dựng máy Oracle theo
runbook, mở cổng 22, cập nhật 4 secrets.
