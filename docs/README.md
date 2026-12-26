# `docs/` — bản đồ tài liệu: cái nào ĐANG HIỆU LỰC, cái nào chỉ THAM KHẢO

> Nhiều file tên "MASTER/OS/phases" đã bị thay thế. **Thêm/thay tài liệu thì cập nhật bảng dưới.**

## 1. Nguồn THI HÀNH (đọc đầu phiên, làm theo)

| File                                                  | Vai trò                                                                                   |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `../CLAUDE.md`                                        | Luật làm việc hiện hành của AI                                                            |
| `claude-md-chi-tiet.md`                               | Lý do, lịch sử của từng luật `CLAUDE.md` (theo số mục §)                                  |
| `../PROGRESS.md`                                      | Trạng thái: giai đoạn · tiếp theo · việc tay · nợ mở                                      |
| `../PROJECT.md`                                       | Cần xây gì: MVP, schema, DoD                                                              |
| `research/kien-truc-va-ha-tang.md` mục [1]            | Kiến trúc chuẩn (khuôn "thêm môn học mới")                                                |
| `changelog/`                                          | Mỗi PR một file (`npm run changelog`)                                                     |
| `specs/`                                              | Đặc tả tính năng (cổng `feat(` cần link)                                                  |
| `research/`                                           | Nghiên cứu: năng lực theo tuổi, đồng hành, thanh toán…                                    |
| `adr/`                                                | Quyết định kiến trúc, đánh số tăng dần (`ls docs/adr/`; 0013 tích hợp ECC)                |
| `templates/`                                          | Khuôn đặc tả + DESIGN_SPEC + ADR + threat model + quản trị dữ liệu                        |
| `AI_DEVELOPMENT_PROTOCOL.md`                          | Quy trình "kín" 5 vai: state machine, artifact, khoá file, QA, quyền sửa, PR/merge        |
| `AI_DEVELOPMENT_PIPELINES.md`                         | Chọn model/effort theo rủi ro (bổ sung PROTOCOL)                                          |
| `framework/QUY-TRINH-AUDIT.md`                        | Audit toàn diện 11 tầng (+ 8b ảnh chụp trang)                                             |
| `framework/KHUNG-1..3-*.md`, `framework/BO-SUNG-*.md` | Quy trình 9 giai đoạn, luật AI, chuẩn chất lượng                                          |
| `goals/`                                              | Mục tiêu lớn đang mở (AI Systems Architect, Learning UX, gỡ bốn môn); DONE sang `legacy/` |

## 2. VẬN HÀNH (đọc khi deploy / sự cố / cấu hình)

`deploy-vps-ubuntu.md` (deploy chính) · `DEPLOY.md` (deploy + fix nhanh) · `rollback-runbook.md` ·
`ke-hoach-khoi-phuc-su-co-server.md` (server sập) · `runbook-dung-vps-moi-tu-dau.md` · `setup-postgresql-vps.md` ·
`cloudflare-setup.md` · `nginx-hub-apex.md` · `email-setup.md` · `huong-dan-lien-ket-facebook-apple-microsoft.md` ·
`van-hanh-khoa-ma-hoa.md` · `seed-guide.md` · `kiem-thu-restore-into-staging.md` · `kiem-tra-tay-thanh-toan-google-login.md` ·
`huong-dan-tu-host-scale-50k.md` · `system-requirements.md` · `migration-thoat-ly-supabase.md` (rời Supabase + cache TTS) ·
`doi-ten-mien-chinh-org.md` · `runbook-platform-v2-production-deployment.md` · `ops/COMPREHENSIVE-AUDIT-STATUS.md` ·
`ops/repository-settings.md` · `ops/postmortem/` · `ops/ai-eval-red-team.md` · `ops/supply-chain.md` ·
`ops/dns-aid.md` (DNS cho tác tử AI, việc tay) · `FEATURE-MAP.md` (**sinh tự động**, `npm run gen:feature-map`).

## 3. THAM KHẢO — KHÔNG phải backlog đang chạy

Tầm nhìn/kế hoạch cũ hoặc kho nghiệm thu; **không lấy làm việc tiếp theo** (chỉ ở `PROGRESS.md`). Giữ vì code còn trích số mục
(`packages/core-contracts/*`, `packages/core-errors/*`) và ADR-0003/0004 đối chiếu.

| File / thư mục                       | Là gì                                                                      | Bị thay bởi                                               |
| ------------------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| `MASTER_SPEC.md`                     | Tầm nhìn Đồng Hành Platform v2.0 (2026-08-15)                              | `research/kien-truc-va-ha-tang.md` mục [1] (Q2)           |
| `architecture-v2/` (24 file)         | Đặc tả kiến trúc v2 theo miền                                              | như trên                                                  |
| `phases/` (47 file)                  | "English Tutor OS" phase 00–45                                             | OS v1 **FROZEN**, `legacy/ENGLISH_TUTOR_OS_V1_FROZEN.md`  |
| `OS_COMPLETE_IMPLEMENTATION_PLAN.md` | Kế hoạch OS đến Final Audit                                                | như trên                                                  |
| `OS_EXECUTION_GUIDE.md`              | Điều hành + nghiệm thu OS                                                  | `CLAUDE.md` mục 8–11 + `framework/QUY-TRINH-AUDIT.md`     |
| `OS_PHASE_BACKLOG.md`                | Backlog OS                                                                 | `PROGRESS.md` mục "Tiếp theo"                             |
| `AI_DELIVERY_LOOP.md`                | Vòng lặp AI qua nhiều PR                                                   | `CLAUDE.md` mục 3                                         |
| `DEVELOPMENT_WORKFLOW.md`            | Ý tưởng → production (2026-08)                                             | `CLAUDE.md` mục 3, 8–11 + `templates/dac-ta-tinh-nang.md` |
| `CODEX_CLOUD_SETUP.md`               | Chạy Codex Cloud                                                           | Chỉ khi chạy Codex Cloud; `../AGENTS.md`                  |
| `RECOVERY-V2-RECENT-BRANCHES.md`     | Biên bản khôi phục nhánh v2 (đóng 2026-08-16)                              | Đã xong, giữ làm bằng chứng                               |
| `legacy/`                            | OS v1 frozen · nợ đã đóng · `PROGRESS.md` cũ · lịch sử quy ước `CLAUDE.md` | —                                                         |

Tài liệu khung dài, đọc khi được trỏ tới: `framework/KIEN-TRUC-DIEU-PHOI-3-TANG.md` ·
`framework/PERFORMANCE_OPTIMIZATION.md` · `framework/KHOI-TAO-du-an-moi.md` ·
`framework/HUONG-DAN-cau-hinh-precommit-CI.md`.

## 4. Quy tắc giữ bản đồ này đúng

- Thêm tài liệu thi hành → thêm dòng mục 1 hoặc 2.
- Tài liệu bị thay thế: **đừng xoá**, chuyển xuống mục 3, ghi "bị thay bởi".
- Không tạo thêm "MASTER"/"PLAN" tổng hợp; việc đang chạy chỉ ở `PROGRESS.md`.
