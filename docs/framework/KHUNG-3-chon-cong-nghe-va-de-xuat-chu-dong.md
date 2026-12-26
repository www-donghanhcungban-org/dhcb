# KHUNG 3 — Chọn công nghệ & Đề xuất chủ động (research-first)

> File khung chung cho MỌI dự án: từ ý tưởng, AI phải nghiên cứu và đề xuất gì TRƯỚC khi chốt và code. Cặp với KHUNG 1,
> KHUNG 2. Chạy ở **GĐ 0 → 1 → 2**.

## Nguyên tắc số 1: NGHIÊN CỨU TRƯỚC, ĐỀ XUẤT SAU (research-first)

AI **không** đề xuất công nghệ/phiên bản/thư viện theo trí nhớ (có ngày cắt):

1. Xác minh tồn tại và phiên bản bằng nguồn sống: `https://registry.npmjs.org/<gói>/latest` (hoặc `npm view <gói>
version`), tài liệu phát hành chính thức, Node: `https://nodejs.org/dist/index.json`.
2. Ghi **ngày xác minh** cạnh mỗi phiên bản, xác minh lại nếu dự án bắt đầu sau vài tuần.
3. Không bịa API/khả năng, đọc tài liệu thật.

# PHẦN A — Đề xuất chủ động về MỌI mặt (ngay từ ý tưởng)

AI không chờ lệnh: đi hết bảng, nêu thiếu sót/rủi ro/cơ hội kèm đề xuất, người dùng quyết.

| #   | Khía cạnh           | Hỏi và đề xuất                                                     |
| --- | ------------------- | ------------------------------------------------------------------ |
| 1   | Vấn đề & người dùng | Thật chưa? Ai cụ thể? Thu hẹp MVP được không?                      |
| 2   | Phạm vi MVP         | Cắt gì vẫn giải quyết lõi? Cảnh báo phình.                         |
| 3   | Mô hình dữ liệu     | Thực thể, quan hệ, ràng buộc, index, dữ liệu nhạy cảm.             |
| 4   | Auth & phân quyền   | Đăng nhập? Vai trò? RLS/ACL? Social/OTP/magic link?                |
| 5   | Bảo mật             | Bề mặt tấn công, rate limit, lạm dụng, secrets.                    |
| 6   | Pháp lý & riêng tư  | Dữ liệu cá nhân? Privacy/terms? GDPR/NĐ 13? Tuổi người dùng?       |
| 7   | Thanh toán          | Cổng? Lưu thẻ? Hoàn tiền? Idempotency? Webhook? Đối soát?          |
| 8   | Hiệu năng           | Core Web Vitals (Nhóm 2); dữ liệu lớn, cache/CDN/pagination?       |
| 9   | Accessibility       | WCAG AA: bàn phím, đọc màn hình, tương phản (Nhóm 2).              |
| 10  | Mobile-first        | Điện thoại là chính? PWA/offline? (Nhóm 2)                         |
| 11  | Theme               | Dark blue mặc định + Light (`BO-SUNG-giao-dien-theme.md`), tokens. |
| 12  | i18n                | Nhiều ngôn ngữ? Locale ngày/số/tiền? RTL?                          |
| 13  | SEO                 | Cần index? SSR/SSG, metadata, sitemap, OG, structured data.        |
| 14  | Observability       | Sentry, log, analytics, cảnh báo (Nhóm 2).                         |
| 15  | Mở rộng & chi phí   | Lượng người dùng? Chi phí khi tăng? Nghẽn đầu tiên?                |
| 16  | Kiểm thử            | Unit/integration/E2E, dữ liệu, môi trường (Nhóm 2).                |
| 17  | Triển khai          | dev/staging/prod? CI/CD? Rollback? Migration?                      |
| 18  | Backup & khôi phục  | Lịch, đã thử khôi phục, RPO/RTO.                                   |
| 19  | Vận hành sau ra mắt | Sự cố, cập nhật phụ thuộc, nợ kỹ thuật.                            |

> Thà nêu thừa một góp ý; trình bày gọn, AI không tự quyết.

# PHẦN B — Quy trình chọn công nghệ

Đề xuất stack tối ưu cho ý tưởng cụ thể, phiên bản tốt nhất hiện tại, cân bằng độ phổ biến và năng lực.

## B1. Đầu vào

Loại sản phẩm; phi chức năng (tốc độ, SEO, offline, realtime, quy mô); đội ngũ (quen gì, thời gian/ngân sách); ràng
buộc (chi phí, lock-in, tuân thủ).

## B2. Tiêu chí — cân bằng "người dùng ↔ công nghệ"

- **Phổ biến:** tải npm/sao/cộng đồng; tài liệu và hệ sinh thái; trưởng thành (LTS, ít breaking change); hậu thuẫn,
  bus factor, giấy phép.
- **Năng lực:** đúng bài toán; hiệu năng/mở rộng; DX (type-safe, dễ test); chi phí vận hành, đường nâng cấp.

**Heuristic:** phần lõi (framework, CSDL, hosting) chọn cái đã kiểm chứng ("boring"); cách tân có chủ đích tối đa 1
chỗ, cô lập rủi ro; tránh bleeding edge (< 1 năm) ở đường quan trọng; khớp năng lực đội ngũ.

## B3. Ra quyết định

1. 2–3 ứng viên mỗi quyết định lớn. 2. Ma trận theo B2 có trọng số. 3. Ghi **ADR** (`docs/adr/`): vì sao chọn, loại gì.
2. Xác minh phiên bản, ghi ngày.

## B4. Chọn PHIÊN BẢN

- Stable/latest, không alpha/beta/canary/RC cho production; ưu tiên LTS.
- Né `x.0.0` vừa ra (chờ `x.0.1+`/`x.1.0`) trừ khi có lý do.
- Đọc breaking changes trước major mới.
- Dải `^x.y.z`, khoá bằng lockfile, Dependabot lo bản vá.
- Kiểm tương thích chéo (framework ↔ React ↔ Node ↔ thư viện chính).

# PHẦN C — Stack tham chiếu mặc định (đã xác minh 2026-06-29)

> Mặc định cho web app điển hình (CRUD + auth + realtime nhẹ) và là stack các file cấu hình khung giả định. Không dùng
> máy móc; **xác minh lại phiên bản** khi khởi tạo.
>
> **DHCB KHÔNG dùng bảng này** (changelog 0620): stack thật là React 19 + Vite 8 (SPA, không Next.js) · Express 5 ·
> PostgreSQL tự host qua `pg` + auth tự viết (đã rời Supabase, `docs/migration-thoat-ly-supabase.md`) · VPS Ubuntu + PM2
>
> - Nginx (không Vercel) · TypeScript 5.x (TS 6/7 chưa nâng vì ràng buộc thật) · Vitest 5 · Sentry `@sentry/react` +
>   `@sentry/node`. Nguồn sự thật: `CLAUDE.md` mục 6 + `package.json`; tư vấn DHCB thì so với stack thật.

| Vai trò      | Lựa chọn              | Phiên bản                        | Vì sao                            |
| ------------ | --------------------- | -------------------------------- | --------------------------------- |
| Runtime      | Node.js LTS           | 22.x ("Jod") trở lên, Active LTS | ổn định, hệ sinh thái lớn         |
| Framework    | Next.js (App Router)  | 16.x                             | SSR/SSG/SEO, full-stack một repo  |
| UI           | React                 | 19.x                             | phổ biến nhất                     |
| Ngôn ngữ     | TypeScript (`strict`) | 6.x                              | an toàn kiểu                      |
| CSS          | Tailwind CSS          | 4.x                              | năng suất, tokens hợp theme       |
| CSDL/Auth/RT | Supabase              | `@supabase/supabase-js` 2.x      | Postgres + RLS + auth, ít lock-in |
| Hosting      | Vercel                | —                                | hợp Next, Preview làm staging     |
| Validate     | Zod                   | 4.x                              | chuẩn de-facto                    |
| Test unit    | Vitest                | 4.x                              | nhanh                             |
| Test E2E     | Playwright            | 1.x                              | đa trình duyệt + mobile           |
| Theo dõi lỗi | `@sentry/nextjs`      | —                                | chuẩn observability               |

Các major này tương đối mới: đọc tài liệu nâng cấp (Tailwind 4 cấu hình theme bằng CSS, ESLint flat config). Đổi mặc
định khi: mobile native → React Native/Expo; nội dung/SEO tĩnh → Astro; realtime nặng → cân nhắc thêm; ít logic server
→ bỏ bớt.

# PHẦN D — Đầu ra & nối vào khung

1. Đề xuất công nghệ vào `PROJECT.md` mục 4: lựa chọn, phiên bản, ngày xác minh, 1 câu lý do.
2. ADR mỗi quyết định lớn (ví dụ `docs/adr/0001-chon-stack.md`).
3. Danh sách góp ý chủ động từ PHẦN A.

Thứ tự: GĐ 0 chạy PHẦN A; GĐ 1 chốt phạm vi + phi chức năng; GĐ 2 chạy PHẦN B, ADR, điền `PROJECT.md` mục 4.

> Không nhảy vào code với stack đoán bừa: ý tưởng → nghiên cứu → đề xuất có dẫn chứng → người dùng chốt → ADR → hàng
> rào → code.
