# Bổ sung chất lượng — Nhóm 2

> Gắn vào KHUNG 1, KHUNG 2, Nhóm 1: **mobile-first, hiệu năng, E2E + a11y tự động, UI/UX, chống lỗi logic**.
> Mỗi checklist kèm hàng rào máy chạy được.

## Các bổ sung gắn vào khung ở đâu

| Bổ sung                    | GĐ         | Hàng rào tự động                                  |
| -------------------------- | ---------- | ------------------------------------------------- |
| Mobile-first               | 2 & 4      | Playwright project `mobile`                       |
| Budget + Lighthouse CI     | 5 & 6      | `lighthouserc.json` + workflow                    |
| Accessibility tự động      | 4 & 5      | `eslint-plugin-jsx-a11y` + `@axe-core/playwright` |
| E2E (Playwright)           | 5          | `playwright.config.ts`                            |
| Ngưỡng coverage            | 5          | `vitest` coverage thresholds                      |
| Checklist trạng thái UI/UX | 4          | PR template                                       |
| Chống lỗi logic            | 4 & 5      | review + test biên                                |
| Sentry                     | 6 & 8      | `@sentry/nextjs`                                  |
| Issue template + CHANGELOG | Xuyên suốt | GitHub templates                                  |

## 1. Mobile-first

Thiết kế màn nhỏ trước, mở rộng bằng `sm:`/`md:`/`lg:`. Checklist mỗi màn hình:

- [ ] Ổn ở ~360px; không cuộn ngang ở breakpoint nào.
- [ ] Vùng chạm ≥ 44×44px (WCAG 2.2 AA tối thiểu 24px).
- [ ] `<meta name="viewport" content="width=device-width, initial-scale=1" />` (Next: export `viewport`).
- [ ] `env(safe-area-inset-*)` cho header/footer cố định.
- [ ] Cỡ chữ input ≥ 16px (tránh zoom iOS).
- [ ] Ảnh `next/image` có `width`/`height` hoặc `fill` + `sizes`; font qua `next/font`.
- [ ] Bàn phím ảo không che ô nhập hay nút submit.
- [ ] Thử thiết bị thật hoặc project `mobile` (mục 4).

Playwright chạy smoke trên `Pixel 5` lẫn desktop (`playwright.config.ts`); gãy mobile là CI đỏ.

## 2. Performance budget & Lighthouse CI

Đặt mục tiêu trong `PROJECT.md` mục 3, ép bằng cổng PR. **Core Web Vitals** (4G/thiết bị tầm trung): LCP ≤ 2.5s ·
INP ≤ 200ms · CLS ≤ 0.1. **Lighthouse mobile** Performance, Accessibility, Best Practices, SEO đều ≥ 90.

```bash
npm install --save-dev @lhci/cli
```

`lighthouserc.json` (gốc repo) khai URL + assertion; `.github/workflows/lighthouse-ci.yml` build, đo, **fail PR nếu
dưới ngưỡng**. `numberOfRuns: 3` (trung vị) chống nhiễu; assertion quá ngặt thì hạ riêng chỉ số đó về `"warn"` rồi
siết dần, đừng tắt cả cổng.

## 3. Accessibility tự động (a11y)

**Tĩnh:** `eslint-config-next` đã có jsx-a11y cốt lõi; `eslint.config.mjs` siết thêm (`jsx-a11y/no-autofocus`,
`jsx-a11y/label-has-associated-control`).
**Động:** axe quét DOM thật, mỗi smoke E2E kèm một lần (`e2e/smoke.spec.ts`), bắt tương phản, heading, focus trap, ARIA.

```bash
npm install --save-dev @axe-core/playwright
```

**Vẫn kiểm tay:**

- [ ] Luồng chính chỉ bằng bàn phím (Tab/Shift-Tab/Enter/Esc), focus rõ.
- [ ] Một lượt VoiceOver/TalkBack cho luồng quan trọng nhất.
- [ ] `prefers-reduced-motion`.

## 4. Kiểm thử mở rộng — E2E (Playwright) + coverage

```bash
npm install --save-dev @playwright/test
npx playwright install --with-deps
```

`playwright.config.ts` có 2 project `desktop` (Chromium) và `mobile` (Pixel 5). Viết E2E cho đường quan trọng nhất; mỗi
ca chạy độc lập, tự dọn, không phụ thuộc thứ tự, dùng `getByRole`/`getByLabel`.

Coverage (`vitest.config.ts`) là **sàn tối thiểu, không phải mục tiêu** (vd 70%); ưu tiên chất lượng test đường quan
trọng + biên.

```bash
npm install --save-dev @vitest/coverage-v8
```

Chạy `npm run test:coverage`.

**Dữ liệu test:** unit/integration dùng factory/fixture, không dump production; E2E trên Supabase staging (Preview),
**không bao giờ** dữ liệu thật; cố định `Date`/seed để tất định.

## 5. UI/UX — checklist trạng thái & tương tác

**Màn hình dữ liệu đủ 4 trạng thái:**

- [ ] Đang tải: skeleton/spinner, không trắng/nhảy layout.
- [ ] Rỗng: thông điệp + hành động gợi ý.
- [ ] Lỗi: thân thiện (không stack trace) + thử lại.
- [ ] Có dữ liệu.

**Form & hành động:**

- [ ] Validate inline, nói cách sửa.
- [ ] Submit disable + loading (chặn double-submit).
- [ ] Phản hồi rõ; thất bại giữ dữ liệu đã nhập.
- [ ] Xoá cần xác nhận, ưu tiên undo.

**Phản hồi:**

- [ ] Thao tác > ~400ms có chỉ báo; tôn trọng `prefers-reduced-motion`; optimistic UI có rollback (mục 6).

## 6. Chống lỗi logic (type-checker KHÔNG bắt được)

Checklist khi viết và review logic nghiệp vụ:

- [ ] Mảng rỗng, 1 phần tử, rất nhiều.
- [ ] `null`/`undefined`/`""`/`0` phân biệt "không có" và "bằng 0" (`??` vs `||`).
- [ ] Off-by-one (vòng lặp, phân trang, cắt chuỗi, chỉ số; `noUncheckedIndexedAccess`).
- [ ] Tiền dùng số nguyên/decimal, không float; chia 0, tràn, làm tròn.
- [ ] Lưu và tính UTC, đổi địa phương khi hiển thị; test múi giờ, DST, chuyển ngày.
- [ ] Race condition (khoá, disable nút, idempotency).
- [ ] Gửi lại không tạo trùng / tính tiền 2 lần.
- [ ] `await` đúng chỗ, không promise trôi (`no-floating-promises`).
- [ ] Phản hồi cũ về sau không ghi đè mới.
- [ ] Một nguồn sự thật, cập nhật đồng bộ mọi nơi.
- [ ] Optimistic update rollback khi lỗi.
- [ ] Giao dịch nhiều bước: xong cả hoặc rollback cả.

> Mỗi nhánh logic phức tạp có ít nhất một test ca biên.

## 7. Observability — Sentry (GĐ 6)

```bash
npx @sentry/wizard@latest -i nextjs
```

- [ ] `SENTRY_DSN` qua env (`lib/env.ts`), không hard-code.
- [ ] `environment: process.env.NODE_ENV` tách dev/staging/prod.
- [ ] Cảnh báo lỗi mới/tăng đột biến.
- [ ] Lọc nhạy cảm (`beforeSend`), không gửi token/PII.

Tối thiểu bắt lỗi chưa xử lý ở client và server.

## 8. Quản lý dự án — issue template & CHANGELOG

Issue templates (`.github/ISSUE_TEMPLATE/`) ép đủ bước tái hiện, kỳ vọng/thực tế, tiêu chí chấp nhận (gắn Definition of
Ready). `CHANGELOG.md` theo _Keep a Changelog_ (mục "Unreleased" viết tay; sau có thể sinh bằng
`standard-version`/`changesets`). Cuối mỗi đợt: cập nhật `PROGRESS.md`, hỏi gì tốt/vướng/đổi gì, ghi nợ.

## Tóm tắt: đặt file vào đâu

```
dự-án/
├─ lighthouserc.json        ngưỡng Lighthouse
├─ playwright.config.ts     E2E desktop + mobile
├─ CHANGELOG.md
├─ e2e/smoke.spec.ts        E2E mẫu + axe
├─ vitest.config.ts         thêm ngưỡng coverage
├─ eslint.config.mjs        siết jsx-a11y
└─ .github/
   ├─ ISSUE_TEMPLATE/       bug_report.md, feature_request.md, config.yml
   └─ workflows/lighthouse-ci.yml
```

Gói cần cài gộp ở `MERGE-vao-package.json.md`; cài xong chạy lại **Bước 14 (kiểm chứng hàng rào)** trong hướng dẫn
pre-commit/CI.
