# KHUNG 1 — Quy trình & Tiêu chuẩn phát triển phần mềm

> File khung chung cho MỌI dự án: làm gì, theo trình tự nào, đạt chuẩn gì. Cặp với **KHUNG 2** (luật AI + mẫu định
> nghĩa dự án) sinh ra `PROJECT.md` và `CLAUDE.md`.

## Cách dùng

1. Đọc khung này. 2. Điền Mẫu định nghĩa dự án (KHUNG 2) thành `PROJECT.md`. 3. Tinh chỉnh `CLAUDE.md`.
2. Đi qua từng giai đoạn, **không bỏ**, qua cổng mới sang giai đoạn sau.

## 7 nguyên tắc nền tảng

1. **Bắt lỗi sớm nhất** (shift-left).
2. **An toàn kiểu:** TypeScript `strict`, không `any`, dữ liệu ngoài validate lúc chạy.
3. **Bảo mật từ thiết kế:** đầu vào đều độc hại, không tin client, logic nhạy cảm ở server.
4. **Một nguồn sự thật** (DRY).
5. **Mọi thay đổi quay lại được:** commit nhỏ, migration có phiên bản, kế hoạch rollback.
6. **Tự động hoá thay kỷ luật:** máy kiểm được thì bắt buộc tự động.
7. **Ghi "tại sao"** trong tài liệu/comment.

## Tổng quan 9 giai đoạn

| GĐ  | Tên                    | Thời gian (solo) | Cổng để qua                                  |
| --- | ---------------------- | ---------------- | -------------------------------------------- |
| 0   | Ý tưởng & Xác thực     | 3–7 ngày         | Có bằng chứng nhu cầu thật                   |
| 1   | Lập kế hoạch & Phạm vi | 2–4 ngày         | MVP + tiêu chí chấp nhận + DoD               |
| 2   | Thiết kế               | 3–7 ngày         | Schema + kiến trúc + API contract được duyệt |
| 3   | Thiết lập môi trường   | 1–2 ngày         | Hàng rào tự động chạy, deploy thử OK         |
| 4   | Phát triển             | 60–70%           | Đạt tiêu chí chấp nhận                       |
| 5   | Kiểm thử               | Đan xen GĐ 4     | Test xanh, đủ loại kiểm thử bắt buộc         |
| 6   | Triển khai             | 1–2 ngày         | Cổng CI/CD đạt, backup & rollback sẵn        |
| 7   | Ra mắt                 | ~1 tuần          | Checklist pháp lý/SEO/onboarding đủ          |
| 8   | Sau ra mắt             | Liên tục         | Giám sát và cải tiến                         |

## Giai đoạn 0 — Ý tưởng & Xác thực

- [ ] Phát biểu vấn đề 1–2 câu (ai, khi nào, đau đâu); người dùng mục tiêu cụ thể.
- [ ] Đối thủ có dẫn chứng; trò chuyện 3–5 người mục tiêu (hỏi vấn đề, đừng bán).
- [ ] Sổ rủi ro: giả định nguy hiểm + cách kiểm chứng.
- [ ] AI chạy PHẦN A của KHUNG 3.

**Cổng:** nêu được một người cụ thể sẽ dùng và lý do. **Đầu ra:** vấn đề + người dùng + giải pháp (nửa trang).

## Giai đoạn 1 — Lập kế hoạch & Phạm vi

- [ ] Phân loại tính năng MoSCoW; tiêu chí chấp nhận đo được cho mỗi Must.
- [ ] User story ("Là [ai], tôi muốn [gì] để [mục đích]") và user flow chính.
- [ ] Yêu cầu phi chức năng: tốc độ, bảo mật, accessibility, thiết bị.
- [ ] Chốt stack theo KHUNG 3 (bản ổn định đã xác minh, ADR).
- [ ] **Đóng băng phạm vi MVP**, ý mới vào danh sách chờ.

**DoD, một tính năng XONG khi:** đúng tiêu chí chấp nhận · qua lint, format, type-check, build · test logic quan trọng
xanh · có trạng thái lỗi/rỗng/tải · chạy điện thoại lẫn máy tính · không bí mật/`console.log` rác · đã tự review diff ·
đã merge nhánh chính và deploy thử OK.

**Cổng:** mọi tính năng MVP có tiêu chí; DoD chốt. **Đầu ra:** MVP ưu tiên + tiêu chí + DoD + lịch.

## Giai đoạn 2 — Thiết kế

**CSDL (khó sửa nhất):**

- [ ] Chuẩn hoá hợp lý (phi chuẩn hoá có chủ đích); `NOT NULL`, `UNIQUE`, kiểu chặt, khoá ngoại + `ON DELETE`.
- [ ] Index cột lọc/sắp xếp/join; **Row Level Security** từ thiết kế.
- [ ] Thời gian UTC; tiền không dùng float.

**Kiến trúc & API:**

- [ ] Hợp đồng API: đầu vào, đầu ra, mã lỗi. Phân định client/server.
- [ ] Mô hình mối đe doạ đơn giản (lạm dụng input, vượt quyền, lộ dữ liệu).

**Giao diện:**

- [ ] Design tokens; **theme Dark blue mặc định + Light** (`BO-SUNG-giao-dien-theme.md`).
- [ ] Mobile-first, responsive (`BO-SUNG-chat-luong-Nhom-2.md` mục 1); WCAG AA cả hai nền.

**Cổng:** schema + kiến trúc + API được duyệt. **Đầu ra:** wireframe, schema, sơ đồ, danh sách endpoint.

## Giai đoạn 3 — Thiết lập môi trường

Dựng hàng rào TRƯỚC khi viết code nghiệp vụ (xem file hướng dẫn pre-commit + CI).

- [ ] TS `strict`; ESLint + Prettier; pre-commit (Husky + lint-staged).
- [ ] CI build+test+lint mỗi push/PR; branch protection (cấm push thẳng, PR + CI xanh).
- [ ] `.env` + `.gitignore` + token phạm vi hẹp; tách dev/staging/prod; Dependabot.

**Cổng:** commit sai bị hook chặn; deploy "Hello World" OK. **Đầu ra:** repo đủ hàng rào, app chạy production.

## Giai đoạn 4 — Phát triển

Trình tự: CSDL → auth → tính năng lõi (theo ưu tiên) → giao diện → lỗi/biên.

- [ ] Không bỏ qua cảnh báo linter/type-checker; validate mọi đầu vào (Zod); thao tác có thể fail có nhánh lỗi.
- [ ] Không số/chuỗi ma thuật; hàm nhỏ; tên tự giải thích; không lặp.
- [ ] Truy vấn tham số hoá; escape HTML; kiểm quyền server.
- [ ] Nhánh riêng; commit nhỏ conventional (`feat`, `fix`, `refactor`, `docs`...); merge qua PR (kể cả làm một mình).

**Cổng:** đạt tiêu chí + DoD + cổng commit/merge (KHUNG 2).

## Giai đoạn 5 — Kiểm thử

Kim tự tháp: nhiều unit → ít integration → ít e2e; ưu tiên đường quan trọng + ca biên, không chạy theo phần trăm.

**TDD cho logic phức tạp/nhạy cảm (khuyến nghị):** với lượt dùng, chấm điểm, thanh toán, hoặc logic CLAUDE.md mục
4.9 yêu cầu test biên: test đỏ trước (RED), code tối thiểu (GREEN), dọn (REFACTOR) không đổi hành vi.

**Debug có hệ thống:** 1) tái hiện ổn định; 2) đọc log/stack thật; 3) một giả thuyết mỗi lần, kiểm chứng; 4) sửa gốc,
không vá triệu chứng (try/catch rỗng, đổi thứ tự né race); 5) thêm test hồi quy.

**Loại bắt buộc:**

- [ ] Biên: ô trống, cực dài, số âm, ký tự lạ, bấm liên tục, mất mạng.
- [ ] Bảo mật: thử đọc dữ liệu người khác, vượt kiểm tra client.
- [ ] A11y: bàn phím, đọc màn hình, tương phản; `jsx-a11y` + axe (Nhóm 2 mục 3).
- [ ] **E2E Playwright** desktop và mobile (Nhóm 2 mục 4).
- [ ] Lighthouse + performance budget (Nhóm 2 mục 2), dữ liệu lớn.
- [ ] Nhiều trình duyệt/kích thước; quan sát 2–3 người thật không hướng dẫn.

**Cổng:** test xanh, đủ loại cho luồng chính.

## Giai đoạn 6 — Triển khai

**Cổng CI/CD:**

- [ ] Test xanh (gồm E2E), build OK, không lỗi type/lint.
- [ ] **Lighthouse CI xanh** (Performance/A11y/Best-Practices/SEO ≥ 90, CWV đạt; `lighthouserc.json`, Nhóm 2 mục 2).
- [ ] Không còn lỗ hổng nghiêm trọng.

**Vận hành:**

- [ ] Migration có phiên bản, rollback được; RLS bật và đã test.
- [ ] Sentry + cảnh báo; backup tự động **đã thử khôi phục**; kế hoạch rollback; staging giống production.

**Cổng:** CI/CD đạt, backup khôi phục được, rollback sẵn.

## Giai đoạn 7 — Ra mắt

- [ ] Privacy policy + terms; SEO (meta, title, OG, sitemap, robots.txt); analytics; trang 404/500.
- [ ] Onboarding; kiểm luồng quan trọng trên production; kênh phản hồi.

Quy trình: soft launch → sửa lỗi nghiêm trọng → public launch → quảng bá đúng kênh → theo dõi 48 giờ.
**Cổng:** người lạ tự dùng được từ link công khai.

## Giai đoạn 8 — Sau ra mắt & Cải tiến

- [ ] Quy trình incident; giám sát lỗi/tốc độ; cập nhật phụ thuộc đều; ghi nợ kỹ thuật.
- [ ] Mọi cải tiến đi lại kế hoạch → code → test → cổng → ra mắt.

## Ba tầng phòng thủ chống lỗi

1. Con người + AI có kỷ luật (file này + KHUNG 2). 2. Pre-commit hooks trên máy. 3. CI + branch protection trước
   nhánh chính. Lỗi lọt tầng này thì tầng sau bắt.
