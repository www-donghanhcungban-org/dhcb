# 0722 — 2026-12-13 — Ghim axe-core 4.14.0 để cổng a11y AAA không quá hạn (PR Dependabot dev-dependencies)

## Yêu cầu

PR Dependabot #1536 (22 bản cập nhật dev-dependencies) làm job `E2E shard 1/6` đỏ hai lần liên tiếp, mỗi lần đúng 30 phút 15 giây.

## Đã làm

- Tái hiện cục bộ: `e2e/a11y-aaa.spec.ts` ca `/login theme=dark-blue` xanh 14,6 giây với `axe-core` 4.14.0 và đỏ với 4.14.1
  (`Test timeout of 30000ms exceeded`, không phải lỗi a11y mới). Cả loạt ca AAA quá hạn nên shard kéo hết 30 phút.
  Bản `@axe-core/playwright` 4.14.1 không phải nguyên nhân: ghim riêng `axe-core` về 4.14.0 là đủ.
- `package.json`: thêm `overrides.axe-core` = 4.14.0 và khai báo `axe-core` 4.14.0 (devDependency, ghim đúng). e2e vốn import
  thẳng `axe-core` mà chưa khai báo (`knip` báo "unlisted"); khai báo luôn đóng điểm này. `@axe-core/playwright` giữ `^4.14.0`.
- 21 bản cập nhật còn lại của nhóm giữ nguyên.

## Quyết định

- Không nới trần thời gian 30 giây và không bỏ ca nào của cổng a11y: cổng đang làm đúng việc phát hiện một hồi quy hiệu năng.
- _Việc sau / xem lại khi:_ có `axe-core` > 4.14.1 hoặc ghi chú phát hành nói đã sửa hồi quy tốc độ đo tương phản; thử gỡ ghim
  bằng cách xoá `overrides.axe-core` rồi chạy lại `e2e/a11y-aaa.spec.ts`. Chưa xác định nguyên nhân gốc trong axe-core (chưa đo sâu).

## Bằng chứng

- Mốc `main`: 1 passed (14,6 s). Chỉ nâng `axe-core` 4.14.1: failed (timeout 30 s). Ghim 4.14.0 trên mã của PR (Playwright 1.65.2): 1 passed (14,0 s).
- `npm ci --dry-run` thoát 0; lockfile chỉ đổi phiên bản `axe-core`. CI của PR chạy đủ 6 shard.
