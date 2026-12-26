---
description: Thiết kế schema DB/API contract TRƯỚC khi viết code, cho tính năng cần bảng/cột Postgres mới hoặc endpoint mới trong apps/server/src/api/ — chốt trước khi implement
---

Thiết kế **contract (schema Postgres và/hoặc API) trước khi code**.

> **TRIGGER:** tính năng cần bảng/cột mới, đổi schema, hoặc endpoint mới/đổi chữ ký trong `apps/server/src/api/`, trước khi
> sửa source.

## Bước 1 — Phạm vi

- **DB:** bảng/cột, kiểu, ràng buộc (FK/unique/check), index; `postgres/migrations/` theo đánh số trong
  `postgres/migrations/README.md`.
- **API:** route (khớp `apps/server/src/routes.ts`), method, request/response (Zod), mã lỗi, yêu cầu `validateAuth()`.
- Đọc `PROJECT.md`/schema trước, không đoán tên; nghi đã có → giao `lookup`.

## Bước 2 — Viết vào đặc tả

`docs/specs/<ngày>-<slug>.md` (khuôn `docs/templates/dac-ta-tinh-nang.md`), mục "điểm chạm file"/"hợp đồng vào-ra":

- DB: DDL thật, **lũy đẳng, rollback được** (CLAUDE.md mục 9).
- API: chữ ký đủ rõ; URL có tiêu đề theo CLAUDE.md mục 7.
- Breaking change với client → nêu rõ (CLAUDE.md mục 12).

## Bước 3 — Đối chiếu bất biến

- Zod ở server; **mọi handler tự kiểm `user_id` qua `validateAuth()`** (CLAUDE.md 4.2; không RLS,
  `docs/adr/0009-thoat-ly-supabase-postgres-tu-host.md`).
- Không secret/PII trong response mặc định.
- Migration có phiên bản, rollback được.
- Đụng lượt AI/gói → `packages/core-billing/plan.ts`, không tự chế đếm lượt song song.

## Bước 4 — Chờ duyệt trước khi code

Người dùng xác nhận spec trước khi sửa source, nhất là breaking change/đổi schema.

## Ranh giới

Thiếu thông tin nghiệp vụ thì hỏi (`/grill`); không code trước khi contract được xác nhận; thay đổi nhỏ không đụng DB/API
mới thì không cần lệnh này.
