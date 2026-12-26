# AUDIT-REPORT 2026-12-26 — toàn diện

## 1. Tóm tắt

HEAD `9580621b`. Không có phát hiện 🔴. 10 phát hiện 🟠, 6 🟢 mới. Phần lớn 🟠 đến từ đợt bỏ gói
trả phí và giới hạn tài khoản chưa xác minh trong cùng ngày.

## 2. Phạm vi và tín hiệu

`xt.py audit plan`: 13 nhóm áp dụng; khoảng 780 file đổi từ lần audit trước. Ba cụm rà chỉ đọc (máy chủ và dữ
liệu, giao diện, hạ tầng và tài liệu), một lượt kiểm chứng đối kháng các 🟠. Đây là audit **rút gọn**.

Chưa soi: IDOR từng handler ở `personal/`, `platform/`, `learning/`, `admin/`; đồng bộ tiến độ; xuất/xoá dữ liệu;
2FA, CSRF/CSP; phần lớn `scripts/` và hook; production, VPS, nginx thật. Chưa đo LCP/INP, chưa chụp trang.
Công cụ thiếu (semgrep, osv-scanner, lighthouse, actionlint, zizmor…) nên phần tương ứng là `chưa biết`.

## 3. Lệnh đã chạy

| Lệnh                                                                  | Kết quả                                                                                |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| typecheck, lint, format:check, build, budget                          | đạt                                                                                    |
| test:coverage                                                         | đỏ: 6 ca quá thời gian khi tải nặng (AUD-TEST-007)                                     |
| npm test                                                              | đạt                                                                                    |
| npm audit --omit=dev, codemap cycles/orphans, check:specs, check:docs | đạt                                                                                    |
| xt doctor                                                             | đỏ: thiếu `@AGENTS.md` (AUD-HAR-009)                                                   |
| progress-check                                                        | đỏ: AUD-DOC-007 đã biết                                                                |
| blueprint-status                                                      | không có `BLUEPRINT.md` (chờ chủ dự án)                                                |
| gitleaks toàn lịch sử                                                 | 22 chỗ, đều từ 2026-10-09 trở về trước (dữ liệu test và AUD-SEC-005); không bí mật mới |
| playwright test (ở máy)                                               | dừng giữa chừng, 377/1574 đạt; CI của cùng commit xanh (run 51938408698)               |

## 4. Phát hiện chi tiết

- **AUD-XFEAT-009 🟠** /api/agent, /api/stt, /api/pronounce-assess chung một bộ đếm tốc độ. đo được: ai.ts:145, stt.ts:80, pronounce-assess.ts:82 không truyền bucket; script tái hiện: agent bị chặn từ lượt 3.
- **AUD-XFEAT-010 🟠** Trợ lý màn hình không chạy: display-capture=() chặn chia sẻ, thân ảnh vượt 64kb, lỗi bị nuốt. đo được: security.ts:107, routes.ts:270, JPEG thử 113–345 KB; suy luận: chặn trên trình duyệt thật.
- **AUD-XFEAT-011 🟠** Hết lượt: không có đường tới xác minh, chỉ tiếng Việt; gọi trực tiếp và TTS nuốt lời báo. đo được: usage.ts LIMIT_MESSAGE; Chat.tsx:928; Companion.tsx:638; lib/tts.ts:530.
- **AUD-DOC-009 🟠** Trang cá nhân còn hứa 14 ngày không giới hạn và thưởng mời bạn. đo được: EmailVerifySection.tsx:160.
- **AUD-DOC-010 🟠** Chân trang hub còn nói trả phí. đo được: apps/hub/src/App.tsx:1135.
- **AUD-HAR-009 🟠** CLAUDE.md mất dòng @AGENTS.md và vài luật sau đợt rút gọn #1645. đo được: xt doctor XC-DOCAI-002; so git show.
- **AUD-SEC-013 🟠** Lập tài khoản mới để né trần 30 lượt; tài khoản đã xác minh không có trần theo người dùng. đo được: auth.ts:230, auth.ts:316; usage.ts nhánh đã xác minh.
- **AUD-CFG-004 🟠** Cảnh báo ngân sách AI không tính TTS, STT, chấm phát âm, vision. đo được: opsAlerts.ts:188,204; không nơi nào ghi recordAiTokenUsage cho các đường này.
- **AUD-SEC-014 🟠** Đổi email không xoá liên kết đặt lại mật khẩu gửi tới email cũ. đo được: chỉ changePassword.ts:48 xoá password_resets; changeEmail không.
- **AUD-DOC-011 🟠** Không có trang Quyền riêng tư / Điều khoản dù thu dữ liệu và nhận đóng góp. đo được: apps/dhcb/src/App.tsx không có route.

## 5. Kế hoạch sửa theo đợt (tự duyệt — theo CLAUDE.md §12)

1. Lời hứa sai, lời báo hết lượt, chung bộ đếm, liên kết đặt lại mật khẩu (DOC-009/010, XFEAT-009/011/012, SEC-014).
2. Trợ lý màn hình (XFEAT-010, CODE-011).
3. Ghi chi phí giọng nói và vision (CFG-004).
4. Tài liệu, `.env.example`, test chập chờn (CFG-005, DOC-012, TEST-007).

Cần chủ dự án: trần an toàn cho tài khoản đã xác minh và giới hạn đăng ký (SEC-013); trang Quyền riêng tư và Điều
khoản (DOC-011).

## 6. Nợ 🟢 giữ lại

- AUD-CFG-005: .env.example thiếu khoảng 13 biến chạy thật và còn chữ VIP/Pro.
- AUD-XFEAT-012: Đặt lại mật khẩu bằng mã email không đánh dấu email đã xác minh.
- AUD-CODE-011: Vision tính lượt khi Gemini lỗi và trả mẫu như thật; phân loại khủng hoảng được hoàn lượt.
- AUD-DOC-012: Chữ cũ: llms/README/FAQ về lượt và gói, lời mời khách ghi 30 lượt/ngày.
- AUD-CI-005: deploy.sh chạy tay nuốt lỗi git fetch/reset.
- AUD-TEST-007: opsAlertRules.test.ts quá 5 giây khi máy tải nặng (6 ca đỏ lượt coverage, xanh lượt hai).
