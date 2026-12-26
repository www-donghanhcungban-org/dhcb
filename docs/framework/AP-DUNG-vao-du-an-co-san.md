# Áp dụng bộ khung vào DỰ ÁN ĐÃ CÓ SẴN (brownfield)

> Dự án mới dùng `KHOI-TAO-du-an-moi.md`; file này để "đắp" khung lên code có sẵn **tăng dần, không làm lại**.
> Với dự án này (bilingual-english-vietnamese): GĐ 4–5, Lớp 1 và Lớp 2 đã xong, nợ lẻ ghi ở `PROGRESS.md`;
> chỉ đọc lại khi áp khung cho phần mới.

## Nguyên tắc cốt lõi

1. **Không "big bang":** áp theo lớp, giá trị cao / rủi ro thấp trước.
2. **Đo trước, sửa sau:** lập baseline, không đặt ngưỡng tuyệt đối ngay.
3. **Đụng đâu dọn đó** với code cũ.
4. **Hành vi không đổi khi dựng hàng rào** (lint/format/type).

## Khung có HAI lớp

- **Lớp 1, quy trình và tiêu chuẩn (mọi stack):** KHUNG 1 (giai đoạn + cổng), KHUNG 2 (luật AI, DoR/DoD, báo cáo
  xác thực), KHUNG 3 (research-first), CLAUDE.md, PROGRESS.md, ADR, checklist Nhóm 1 và 2 (mobile, hiệu năng,
  a11y, UI/UX, chống lỗi logic). Dùng ngay.
- **Lớp 2, file cấu hình Next/Tailwind/Supabase/Vercel** (`eslint.config.mjs`, `playwright.config.ts`,
  `lighthouserc.json`, `lib/env.ts`, `styles/theme.css`, `app/*`, `i18n/*`, workflows...): chỉ áp thẳng nếu trùng
  stack, khác thì lấy ý tưởng (PHẦN D).

## Mang khung sang dự án (một lệnh)

Từ repo khung: `bash copy-framework.sh /đường-dẫn/tới/dự-án`. Không đè file đang chạy: tài liệu + `CLAUDE.md`
(nếu chưa có) copy thẳng, cấu hình vào `_framework-dropins/` để tự merge. Rồi mở phiên Claude Code trong dự án
đích (phiên chỉ nạp luật từ repo của nó).

## PHẦN A — Trình tự áp dụng (4 bước)

### Bước 0 — Hiểu và ghi lại hiện trạng (AI TỰ XÁC ĐỊNH bằng cách đọc repo)

AI **không hỏi** thứ đọc được từ repo; đọc file thật, chỉ hỏi bối cảnh nghiệp vụ.

| Đọc gì                                                                      | Suy ra                               |
| --------------------------------------------------------------------------- | ------------------------------------ |
| `package.json` + lockfile                                                   | framework, thư viện, phiên bản, lệnh |
| `next.config.*` / `vite.config.*` / `svelte.config.*` / `astro.config.*`    | framework, bundler, plugin           |
| `app/` vs `pages/`                                                          | Next App hay Pages Router            |
| `tsconfig.json`                                                             | TS, `strict`, cờ thiếu               |
| `tailwind.config.*` / `postcss.config.*` / `@import "tailwindcss"`          | cách làm CSS + phiên bản             |
| `.eslintrc*` vs `eslint.config.*`                                           | ESLint legacy / flat / chưa có       |
| deps `next-intl`·`react-i18next`·`i18next` + `messages/`·`locales/`·`i18n/` | giải pháp i18n hiện có               |
| `supabase/` · `prisma/` · `drizzle*`                                        | CSDL/ORM, có migration chưa          |
| `vitest`·`jest`·`playwright`·`cypress`                                      | bộ test hiện có                      |
| `.github/workflows/` · `.husky/` · `lint-staged` · `commitlint*`            | CI, hook, quy ước commit             |
| `process.env.*` · `.env*` · `.gitignore`                                    | env đã validate chưa, có lộ bí mật   |

- [ ] AI lập "Hồ sơ dự án" (stack, phiên bản, cấu trúc, đã có / thiếu so với khung) cho người dùng xác nhận.
- [ ] Viết `PROJECT.md` ngược: tính năng, schema, kiến trúc, **nợ kỹ thuật**.
- [ ] Viết `PROGRESS.md` (giai đoạn: thường GĐ 4–5, đã ra mắt là GĐ 8).
- [ ] `CLAUDE.md` điền stack/lệnh thật (mục 10), không để `[ĐIỀN]`.
- [ ] Git hygiene nếu thiếu: `.gitignore` chặn `.env`, nhánh riêng cho mỗi thay đổi.

Chỉ hỏi người dùng: người dùng thật, mục tiêu sản phẩm, ưu tiên/đánh đổi, điểm đau, xác nhận giả định.

### Bước 1 — Dựng hàng rào lên code có sẵn (không đổi hành vi)

- [ ] **Prettier:** format toàn bộ trong MỘT commit riêng.
- [ ] **ESLint:** cảnh báo trước, siết lên error sau.
- [ ] **TypeScript strict tăng dần:** từng cờ (`strict` → `noUncheckedIndexedAccess`...), đếm lỗi bằng
      `tsc --noEmit`, chỗ chưa sửa `// @ts-expect-error` + ghi nợ.
- [ ] **Husky + lint-staged** chỉ file staged.
- [ ] **commitlint** cho commit mới.
- [ ] **CI** lint/type/test/build; lỗi cũ nhiều thì `continue-on-error` tạm, hạ nợ rồi bắt buộc.
- [ ] **Branch protection** `main` (PR + CI xanh + nhánh cập nhật).

### Bước 2 — Lấp lỗ hổng chất lượng (baseline rồi cải thiện)

- [ ] Test phần quan trọng/hay đổi trước; mỗi bug đã gặp một test hồi quy.
- [ ] E2E (Playwright) 1–2 luồng chính; coverage threshold thấp rồi nâng.
- [ ] Lighthouse baseline, budget "không tệ hơn hiện tại" (Nhóm 2 mục 2).
- [ ] axe, sửa theo mức nghiêm trọng (Nhóm 2 mục 3).
- [ ] UI có sẵn: retrofit dần sang design tokens (`styles/theme.css`), không viết lại.
- [ ] Sentry sớm (Nhóm nâng cao mục 3).
- [ ] CSDL đang chạy: dump schema thành migration đầu tiên, sau đó mọi đổi qua migration có phiên bản.

### Bước 3 — Vận hành theo khung

- [ ] Tính năng/sửa lỗi qua DoR → cổng commit → DoD → cổng merge → báo cáo xác thực.
- [ ] Ghi mọi "làm tạm" vào `PROGRESS.md`.
- [ ] Đổi công nghệ lớn: KHUNG 3 (research-first, phiên bản đã xác minh) + ADR.

## PHẦN B — Riêng cho dự án SONG NGỮ (EN–VI)

Đã có i18n đang chạy tốt thì **đừng thay**; `next-intl` chỉ cân nhắc khi giải pháp cũ đang gây đau và đang ở Next
App Router.

- [ ] Đủ khoá cả hai ngôn ngữ, build có cảnh báo khoá thiếu?
- [ ] Chọn ngôn ngữ theo URL (`/en`, `/vi`) hay cookie, có nhớ không?
- [ ] SEO: `hreflang`, canonical, sitemap đủ hai ngôn ngữ?
- [ ] Ngày/số/tiền dùng `Intl` theo locale.
- [ ] Nhãn nút theme, `aria-label`, thông báo lỗi dịch cả hai.
- [ ] Smoke E2E chạy cả `en` lẫn `vi` (`playwright.config.ts`).

## PHẦN C — "Dùng ngay vs cần thay" theo stack

| Bạn đang dùng                 | Lớp 1         | Lớp 2                                                                   |
| ----------------------------- | ------------- | ----------------------------------------------------------------------- |
| Next.js + Tailwind + Supabase | Dùng ngay     | Áp gần hết, chỉnh biến/route                                            |
| Next.js, CSDL/CSS khác        | Dùng ngay     | Giữ ESLint/Playwright/theme, thay phần Supabase/Tailwind                |
| React SPA (Vite/CRA)          | Dùng ngay     | ESLint/Prettier/Vitest/Playwright/tokens; bỏ phần Next                  |
| Vue/Svelte/khác               | Dùng ngay     | Lấy ý tưởng (lint/format/hook/CI/budget/a11y), thay công cụ tương đương |
| Không phải web                | Dùng phần lớn | Bỏ phần web (Lighthouse/theme/PWA)                                      |

Giá trị lớn nhất là Lớp 1; Lớp 2 chỉ là tiện ích cho stack tham chiếu.

## PHẦN D — Học tiếp từ khung / repo / skill BÊN NGOÀI (phương pháp ba cột)

> Rút từ `docs/framework/adopt-from-outside.md` của `seeker19110/project-template` (changelog 0620). Dùng khi được
> bảo "lấy cái hay về" (kể cả khung bản mới). Đọc TRƯỚC khi chép.

1. **Mỗi hạng mục vào đúng MỘT cột:** _Đã có và SÂU HƠN_ (không lấy, ghi mạnh hơn ở đâu) · _Đã có nhưng NÔNG HƠN_
   (chỉ lấy điểm yếu hơn) · _CHƯA CÓ_ (lấy khi qua cổng 2). Chép luật vào chỗ đã có luật là tạo nguồn lệch mới.
2. **Cổng "tốt hơn RÒNG, chứng minh được":** bắt thêm lớp lỗi (nêu ca cụ thể: `TRAPS.md`/bug/PR làm lại) · cùng kết
   quả mà ít code/bước/dependency · biến văn xuôi thành cổng máy · nhanh/rẻ hơn đo được. Trừ chi phí mang thêm.
   Không chứng minh được thì "chưa cần" + **điều kiện xem lại**.
3. **Grep CỔNG ĐANG CHẠY, đừng đọc văn xuôi:** test/script/job CI/ngưỡng (`grep -rn "TRAN_\|THRESHOLD\|BASELINE"`,
   `.github/workflows/`, `scripts/*.test.ts`); đo trên repo thật cả hai chiều (ngưỡng file lớn của khung từng chặn
   5 file dữ liệu > 1 MB hay sửa, changelog 0619).
4. **Kiểm MÂU THUẪN luật:** nói ngược luật DHCB thì không lấy hoặc đưa chủ dự án quyết; luật chặt hơn của DHCB
   thắng (vd chặn MỌI force-push).
5. **Đầu ra:** bản đối chiếu trong changelog đợt tích hợp: đã lấy, bỏ (một câu lý do), "chưa cần" kèm điều kiện.
   Tiền lệ: `0292`, `0294`, `0619`, `0620`.

## Cổng "đã áp khung xong cho dự án cũ"

- [ ] Có `PROJECT.md` (ngược), `PROGRESS.md`, `CLAUDE.md` điền thật.
- [ ] Pre-commit và commit-msg hook chặn được lỗi ở commit mới.
- [ ] CI chạy trên PR; branch protection bật.
- [ ] Có baseline (lint/type/test/Lighthouse/a11y) + kế hoạch hạ nợ.
- [ ] Tính năng mới đầu tiên đã đi trọn DoR → DoD → cổng merge.
