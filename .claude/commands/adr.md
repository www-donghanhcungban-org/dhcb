---
description: Tạo ADR mới (bản ghi quyết định kiến trúc) từ mẫu docs/adr/0000-template.md; đánh số tăng dần, không sửa ADR cũ
---

Tạo **ADR** cho quyết định kỹ thuật lớn, khó đảo (đổi nhà cung cấp DB/AI, cấu trúc workspace, xoá mảng tính năng).
`docs/changelog/` ghi ĐÃ LÀM GÌ, ADR ghi **TẠI SAO**. Ví dụ: `docs/adr/0009-thoat-ly-supabase-postgres-tu-host.md`,
`docs/adr/0010-xoa-ba-tru-career-startup-life.md`.

## Bước 1 — Đánh số và đặt tên (không đoán)

Đọc `docs/adr/`, lấy số lớn nhất + 1 (4 chữ số): `docs/adr/000X-<slug-ngan-khong-dau>.md`.

## Bước 2 — Soạn theo `docs/adr/0000-template.md`

**Trạng thái** (Đề xuất / Đã chấp nhận / Đã thay thế bởi ADR-XXXX) · **Ngày** · **Bối cảnh** · **Quyết định** · **Lý do**
(quan trọng nhất) · **Phương án đã cân nhắc** (2–3 ứng viên thật, vì sao loại) · **Hệ quả** (tích cực, đánh đổi, việc
tiếp). Chạm phiên bản/thư viện → xác minh bằng nguồn sống (`version-check`), ghi ngày.

## Quy tắc bất biến

- **Không sửa ADR cũ**; đổi ý thì viết ADR mới, đánh dấu cũ "Đã thay thế bởi ADR-XXXX".
- ADR "Đề xuất" cần **người dùng duyệt** trước khi "Đã chấp nhận" (CLAUDE.md mục 12).
- Quyết định stack → đối chiếu/cập nhật CLAUDE.md mục 6.

Hỏi nhanh quyết định cần ghi (nếu chưa rõ), rồi làm Bước 1.
