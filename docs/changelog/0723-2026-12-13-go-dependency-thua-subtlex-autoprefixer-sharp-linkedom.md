# 0723 — 2026-12-13 — Gỡ bốn dependency không dùng (audit loại bỏ, đợt 1)

## Yêu cầu

Chủ dự án: audit rồi loại bỏ và tối ưu dự án. `knip` 6.55.0 (chạy chỉ đọc) và script đếm tham chiếu báo bốn khai báo không dùng.

## Đã làm

Gỡ khỏi `package.json` và `package-lock.json` (33 gói khỏi lockfile, gồm các binary native `@img/sharp-*` khoảng 46 MB):

- `subtlex-word-frequencies` (devDependency, 3,5 MB): chỉ xuất hiện trong `package.json` từ #192, không file nào import.
- `autoprefixer` (devDependency): `apps/dhcb/postcss.config.js` và `apps/hub/postcss.config.js` đã ghi rõ bỏ nó (Tailwind 4 tự lo tiền tố).
- `sharp` (devDependency): không tham chiếu ở mã, cấu hình hay script; `npm ls sharp` cho thấy không gói nào khác cần nó.
- `linkedom` ở `package.json` gốc: trùng khai báo, `packages/subject-programming/package.json` đã tự khai báo và vẫn cài.

## Quyết định

- **Chưa gỡ** `pdf-lib` và `@pdf-lib/fontkit` (chỉ `scripts/archive/gen-vocab-pdf.ts` dùng) cùng 18 script `scripts/archive/`: xoá cả nhóm script lưu trữ để PR riêng cho chủ dự án duyệt.
- **Giữ** `@typescript-eslint/eslint-plugin` và `parser`: `knip` báo thừa nhưng ghim tường minh có chủ đích (CLAUDE.md mục 6).
- _Lùi:_ revert commit; `npm ci` cài lại đúng như cũ.

## Bằng chứng

- `npm ci --dry-run` thoát 0. Cổng cục bộ: typecheck, lint, build, format:check, test:coverage (kết quả ghi ở mô tả PR).
- Không đổi mã ứng dụng.
