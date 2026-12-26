# Runbook: Khởi tạo & triển khai một dự án mới

> **Làm gì theo thứ tự** (Phần A), **phải tuân thủ gì** (Phần B), cổng **"sẵn sàng phát triển"** (Phần C). Không bỏ bước.

## Phần 0 — Cấu trúc repo chuẩn

```
dự-án/
├─ CLAUDE.md · PROJECT.md · PROGRESS.md · CHANGELOG.md
├─ docs/
│  ├─ framework/   KHUNG-1, KHUNG-2, KHUNG-3, HUONG-DAN-cau-hinh-precommit-CI,
│  │               BO-SUNG-chat-luong-Nhom-1, -Nhom-2, BO-SUNG-giao-dien-theme,
│  │               BO-SUNG-nang-cao-i18n-PWA-Sentry-SEO (đều .md)
│  └─ adr/0000-template.md
├─ eslint.config.mjs        ESLint flat config (Next 16 / ESLint 9-10)
├─ postcss.config.mjs       Tailwind v4
├─ .nvmrc · .editorconfig · .env.example
├─ lib/env.ts               xác thực env
├─ styles/theme.css         design tokens (Dark blue + Light)
├─ app/                     trang lỗi, robots/sitemap, manifest, sw (PWA)
├─ i18n/request.ts · messages/*.json
├─ e2e/smoke.spec.ts        E2E mẫu (Playwright + axe)
├─ playwright.config.ts     desktop + mobile
├─ lighthouserc.json        ngân sách hiệu năng
├─ supabase/migrations/
└─ .github/                 pull_request_template.md, ISSUE_TEMPLATE/, dependabot.yml,
                            workflows/ci.yml, workflows/lighthouse-ci.yml
```

## Phần A — LÀM GÌ

### Bước 0 — Đưa khung vào repo

- [ ] Copy 4 file khung vào `docs/framework/`.
- [ ] Copy `CLAUDE.md`, `adr-template.md` (→ `docs/adr/0000-template.md`), `lib/env.ts`, `pull_request_template.md` theo
      Phần 0.

### Bước 1 — Định nghĩa dự án → `PROJECT.md` (GĐ 0–2)

- [ ] Điền Mẫu định nghĩa (KHUNG 2 Phần B).
- [ ] AI chạy KHUNG 3: đề xuất mọi mặt (PHẦN A) + công nghệ với phiên bản đã xác minh nguồn sống (PHẦN B), ADR.
- [ ] Chốt `PROJECT.md`, stack ghi phiên bản + ngày xác minh.
- **Tuân thủ:** mỗi Must có tiêu chí đo được; đóng băng phạm vi MVP; không đoán phiên bản.

### Bước 2 — Tạo `CLAUDE.md`

- [ ] Điền mọi `[ĐIỀN: ...]` từ `PROJECT.md` (stack, lệnh dev/build/test/type-check/format/migration, thư mục, đặt tên,
      thư viện, giai đoạn).
- [ ] Giữ < 200 dòng, chi tiết ở `docs/framework/`.

### Bước 3 — Khởi tạo dự án + Git

- [ ] `npx create-next-app@latest` (TS, Tailwind, ESLint); `git init`, repo GitHub, commit đầu.
- [ ] `.gitignore` chặn `.env`, `.env*.local`, `node_modules`, `.next`.
- **Tuân thủ:** không commit `.env`/bí mật.

### Bước 4 — Dựng hàng rào (theo `HUONG-DAN-cau-hinh-precommit-CI.md`, 14 bước)

- [ ] TS `strict` + `noUncheckedIndexedAccess`...
- [ ] ESLint (no-explicit-any, no-floating-promises, `jsx-a11y/recommended`) + Prettier.
- [ ] Husky + lint-staged (pre-commit: lint+format+type-check); commitlint (commit-msg).
- [ ] Vitest + ngưỡng coverage (`npm run test:coverage`); Playwright + axe (`npm run test:e2e`).
- [ ] CI: build + lint + type-check + format:check + test + `npm audit`; Lighthouse CI trên PR; Dependabot.
- **Tuân thủ:** không bỏ bước nào của hàng rào.

### Bước 5 — File bổ sung chất lượng

- [ ] `lib/env.ts`: đổi tên biến, dùng `clientEnv`/`serverEnv`.
- [ ] `styles/theme.css`: nối Tailwind + no-flash + nút chuyển (`BO-SUNG-giao-dien-theme.md`), Dark blue mặc định + Light.
- [ ] `e2e/smoke.spec.ts` khớp luồng thật; PR template, `ISSUE_TEMPLATE/`, `CHANGELOG.md`; `docs/adr/`.

### Bước 6 — Branch protection (GitHub UI)

- [ ] `main`: bắt PR, status check CI xanh, nhánh cập nhật.
- **Tuân thủ:** không gì vào `main` khi CI chưa xanh.

### Bước 7 — Supabase + migration đầu tiên

- [ ] `npx supabase init` → `link`, commit `supabase/`.
- [ ] Schema qua migration (`supabase migration new ...` hoặc `db diff`), bật và **test RLS**, commit
      `supabase/migrations/`.
- **Tuân thủ:** đổi CSDL qua migration có phiên bản, có đường rollback (migration bù trừ hoặc backup).

### Bước 8 — Deploy thử Vercel

- [ ] Kết nối repo; env riêng Production và Preview (Preview trỏ Supabase staging); build OK, mỗi PR có Preview.
- **Tuân thủ:** chỉ `main` deploy production.

### Bước 9 — Kiểm chứng hàng rào

- [ ] Commit message sai → bị chặn. Code sai kiểu → pre-commit chặn. PR thử đỏ → không merge được.
- Không bị chặn → quay lại Bước 4/6.

> Hết Bước 9 = sẵn sàng phát triển (GĐ 4), mỗi tính năng qua cổng commit/merge trong `CLAUDE.md`.

## Phần B — PHẢI TUÂN THỦ GÌ (bất biến)

**Mã và kiểu:** TS `strict`, không `any`; validate lúc chạy mọi đầu vào (người dùng, API, CSDL); thao tác có thể fail
có xử lý lỗi + trạng thái tải/rỗng/lỗi; không lặp logic, hàm nhỏ, không số/chuỗi ma thuật.

**Bảo mật:** bí mật không vào Git; logic nhạy cảm ở server; truy vấn tham số hoá, escape HTML; RLS bật và test trước khi
mở cho người ngoài.

**Git:** mỗi việc một nhánh, commit nhỏ, conventional commits; mọi merge qua PR, CI xanh, **không push thẳng `main`**.

**Chất lượng:** XONG khi đạt DoD (checklist PR); BẮT ĐẦU khi đạt Definition of Ready (tiêu chí rõ, không câu hỏi mở, gói
trong một PR).

**Hành vi AI:** không bịa; đọc file thật, chạy lệnh thật; xuất báo cáo xác thực trước commit/merge, có ❌ thì không; dừng
hỏi khi mơ hồ / không hoàn tác được / đụng bảo mật, thanh toán, dữ liệu thật; chủ động góp ý.

**Dữ liệu và vận hành:** đổi CSDL qua migration có rollback; backup đã thử khôi phục; không test trên dữ liệu production;
tách dev/staging/production.

## Phần C — Cổng "Sẵn sàng phát triển"

- [ ] `PROJECT.md` hoàn chỉnh, đã qua phản biện.
- [ ] `CLAUDE.md` không còn `[ĐIỀN]`.
- [ ] Repo + GitHub + `.gitignore` chặn bí mật.
- [ ] Pre-commit và commit-msg hook đã thử, chặn được.
- [ ] CI chạy trên PR, branch protection không cho merge khi đỏ.
- [ ] `lib/env.ts` chạy, env đặt cho Production và Preview.
- [ ] Supabase nối, RLS bật, migration đầu đã commit.
- [ ] Deploy Vercel OK, Preview tự sinh.
- [ ] Backup CSDL đã bật.
