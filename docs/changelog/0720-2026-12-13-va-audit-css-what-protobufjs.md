# 0720 — 2026-12-13 — Vá hai lỗ hổng npm audit (css-what, protobufjs) bằng nâng lockfile

## Yêu cầu

Job `npm audit + chu trình import` của CI đỏ trên mọi PR (kể cả #1542) vì hai advisory mới ở dependency chạy thật, mức moderate.
Không do mã dự án: advisory mới công bố, `package-lock.json` chưa đổi.

## Đã làm

- `npm audit fix --package-lock-only`: chỉ đổi lockfile, hai gói gián tiếp, cùng dòng phiên bản:
  - `css-what` 8.0.0 → 8.1.0 (selector lồng sâu làm tràn stack parser; re-emit ký tự CSS thô).
  - `protobufjs` 7.6.5 → 7.6.6 (đệ quy không giới hạn ở `Any.fromObject`; giải mã chéo ranh giới field/message).
- Không đổi `package.json`, không đổi mã ứng dụng.

## Quyết định

- Vá bằng PR riêng, nhỏ, thay vì gộp vào PR nâng khung X-Templates (#1542): hai việc độc lập, dễ revert từng cái.
- _Lùi:_ revert commit này; audit sẽ đỏ lại cho tới khi có bản vá khác.

## Bằng chứng

- `npm ci` thoát 0; `npm audit --omit=dev`: 0 lỗ hổng; `npm run build` thoát 0.
- Các cổng còn lại do CI của PR chạy.
