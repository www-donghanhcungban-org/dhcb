---
description: Review code trước khi mở PR — gọi skill code-review (+ subagent security-reviewer nếu chạm vùng nhạy cảm) đọc logic/thiết kế trên diff, khác /gate (chỉ máy chạy build/lint/test)
---

**Rà code trước khi mở PR:** đọc logic/thiết kế/tái sử dụng, bổ sung `/gate` (chỉ máy chạy); làm **cả hai**.

> **TRIGGER:** người dùng nói đã xong và sắp mở PR ("xong rồi", "review giúp trước khi PR", "chuẩn bị PR"), hoặc diff đủ
> lớn/rủi ro.

## Bước 1 — Phạm vi

Mặc định `git diff origin/main...HEAD`; người dùng chỉ định PR/nhánh/đường dẫn thì theo đó.

## Bước 1b — File + luật bằng OpenCodeReview (delegation, không tốn API; ADR-0012)

Chỉ lọc file và khớp luật (`.opencodereview/rule.json`), **không gọi LLM**:

```bash
npm run -s review:ocr:preview -- --format json          # file cần review (mặc định origin/main..HEAD)
npm run -s review:ocr -- delegate rule --format json <file...>   # luật DHCB + luật ngôn ngữ cho từng nhóm file
```

Checklist MỌI file trong `reviewable_files`, mỗi file `reviewed` hoặc `skipped` kèm lý do; dùng luật nhóm làm checklist. Cuối báo
cáo ghi `reviewed/total`, không im lặng bỏ file.

## Bước 2 — `Skill(code-review)`

Effort theo rủi ro (mặc định `medium`; `high` khi chạm nhiều file/luồng chính như AI, thanh toán, nhiều trang).

## Bước 2b — Đối chiếu `TRAPS.md` (changelog `0620`)

`grep -n "^## " TRAPS.md` + tìm theo tên file/khái niệm (hook, worktree, `PROGRESS.md`, overlay, stdin, gitleaks…); mục khớp thì
kiểm diff theo "Cách rà", báo "TRAPS mục N: đã kiểm, sạch / VI PHẠM ở `path:line`".

## Bước 3 — `security-reviewer` nếu chạm vùng nhạy cảm

Auth, SePay, dữ liệu thật, `validateAuth()`, input ngoài chưa rõ validate → `Agent(security-reviewer)` (mục 12).

## Bước 4 — Xử lý phát hiện

Mỗi phát hiện trỏ `path:line` thật + bằng chứng. Phân loại: `defect` · `missing-evidence` (chưa chứng minh) · `missing-input` (đặc tả
thiếu/mâu thuẫn → hỏi) · `cleanup` (không đổi hành vi).

- Lỗi correctness/bảo mật xác nhận → sửa ngay, chạy lại `/gate`, review lại phần sửa.
- Gợi ý đơn giản hoá → để người dùng quyết, không refactor ngoài phạm vi.
- Không có gì → "review sạch, sẵn sàng PR".

## Ranh giới

Không thay `/gate` (mục 8–9); không tự merge/tạo PR nếu chưa được yêu cầu; vấn đề kiến trúc lớn → mục 12, dừng hỏi (cân nhắc `/grill`).
