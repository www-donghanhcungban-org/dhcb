---
description: Cổng commit/merge + Báo cáo xác thực — chạy build/typecheck/lint/format/test rồi xuất báo cáo theo CLAUDE.md mục 10; chặn nếu có mục ❌
---

Chạy **cổng chất lượng** rồi xuất **Báo cáo xác thực** (CLAUDE.md mục 8–10). Không commit/merge khi còn ❌. Hook
`pre-commit-gate.sh` tự chặn `git commit` khi `typecheck`/`lint`/`test` đỏ; `/gate` để chủ động chạy trước hoặc chế độ merge.

## Bước 1 — Cổng commit (mục 8), chạy tuần tự, đọc output thật

```
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
```

`/gate merge` thêm: toàn bộ test (`npm test`) + `npm run test:coverage` (CI dùng lệnh này, không phải `npm test`, TRAPS.md
mục 3) + `npm run test:e2e` nếu có Playwright.

## Bước 2 — Tự rà diff

`git diff` (stage và chưa): đúng mục tiêu · xoá `console.log`/code chết · không bí mật (`.env`) · input ngoài validate Zod ·
lỗi + tải/rỗng/lỗi trên UI · commit conventional đúng regex `.github/workflows/pr-policy.yml`.

- Đổi `packages/subject-english/*Prompt*.ts` hoặc `packages/core-ai/aiConfig.ts` → `npm run eval:tutor`, dán bảng so baseline
  vào PR. Đổi `packages/subject-programming/feedbackPrompt.ts` → `npm run eval:code-feedback`. Chạm 9 hàm dựng prompt môn Anh
  → `npx vitest run apps/dhcb/src/prompts/golden.test.ts` (bổ sung, không thay eval:tutor).
- Thêm/đổi bài học `packages/subject-programming/` → `npm run gen:lesson-index`, commit `lessonsLazy.ts` cùng đợt.

## Bước 3 — Báo cáo (khuôn mục 10)

```
Build ✅/❌ | Type ✅/❌ (lỗi:..) | Lint ✅/❌ (cảnh báo:..) | Format ✅/❌ | Test ✅/❌ (X/Y)
Đỏ-trước ✅/n-a (fix:/logic mới có test ĐỎ trước khi sửa, hoặc ngoại lệ số ..)
Tự review diff ✅ | Không bí mật/rác ✅ | Tiêu chí chấp nhận ✅ | DoD ✅
Rủi ro/ảnh hưởng: .. | Góp ý cải tiến: ..
KẾT LUẬN: Sẵn sàng  /  Cần xử lý: [..]
```

**Đỏ-trước** (changelog 0620): `fix:` và logic rẽ nhánh mới phải có test tái hiện đã thấy ĐỎ trước khi sửa. `n-a` chỉ theo
danh sách ĐÓNG: (1) chỉ tài liệu/chú thích; (2) cấu hình/hằng không logic; (3) đổi tên/di chuyển cơ học (test cũ phủ); (4) mã
chạy tay một lần đã xong; (5) giao diện thuần trình bày (bằng chứng là ảnh Tầng 8b). Ngoài 5 ca mà thiếu → ❌.

**Có ❌ → sửa, chạy lại TOÀN BỘ, không commit/merge.** Lint 0 cảnh báo (`--max-warnings 0`).

## Chế độ merge (`/gate merge`) — thêm mục 9

Test xanh cả `test:coverage` · cập nhật với `main` nếu GitHub báo xung đột (repo đã tắt "require branches up to date") · đủ
tiêu chí (`PROJECT.md`) + DoD · smoke test luồng chính thật · rà bảo mật (mọi handler kiểm `user_id` qua `validateAuth()`) ·
đổi schema thì có migration đánh số trong `postgres/migrations/`, rollback được · `npm run codemap -- impact <file>` từng file.

Trước push cuối: `rm -rf packages/*/dist dist dist-server` rồi `npm run typecheck` (TRAPS.md mục 3, biến thể #2).

Bắt đầu Bước 1 ngay.
