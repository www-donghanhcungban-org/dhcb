# 0778 · Xoá tài khoản và xuất dữ liệu phủ bảng lượt Companion đang chờ

Ngày 25/12/2026 · nối tiếp xoá tài khoản (`0533`) và hoàn lượt Companion (`0746`)

Bảng `public.companion_pending_usage` (migration `0098`) có cột người dùng nhưng chưa khai trong
`ACCOUNT_TABLES`, nên `accountErasureService.integration.test.ts` đỏ 2/16. CI không chạy test đó nên
không ai thấy.

## Đã làm

- **Khai bảng** trong `ACCOUNT_TABLES`: xoá dòng, xuất `turn_id`, `day`, `subject`, `created_at` (cùng
  cách `daily_usage` được đối xử).
- **Sửa một deadlock:** trước đây `daily_usage` bị xoá trước, dòng chờ chỉ mất theo cascade ở cuối.
  `finish_companion_usage` chạy xen giữa (xoá dòng chờ rồi mới sửa bộ đếm) khoá theo thứ tự ngược lại,
  Postgres huỷ một bên (`40P01`). Nay dòng chờ đứng trước `daily_usage`.
- **CI:** job `sql-prepare` chạy thêm bốn test cần Postgres thật: xoá tài khoản, xoá dữ liệu Personal OS,
  thẻ hôm nay, hai lần đồng bộ tiến độ cùng lúc.
- Cập nhật bảng liệt kê trong đặc tả `docs/specs/2026-10-08-xoa-tai-khoan-va-xuat-du-lieu.md`.

## Còn treo

- `beginCompanionUsage` chạy đúng lúc đang xoá tài khoản vẫn có thể deadlock: nó giữ khoá dòng
  `daily_usage` rồi chờ khoá `public.users`. Suy từ mã, chưa tái hiện; đợt này không đổi.

## Kiểm chứng

- Test viết trước, đỏ trên mã cũ (4 ca, có `deadlock detected`) rồi xanh. Đặt mục mới sau `daily_usage`
  thì ca chen giữa và ca thứ tự đỏ lại.
- PostgreSQL 17.10 thật, áp đủ migration: bốn tệp tích hợp, mỗi tệp 3 lượt đều xanh; chạy sau
  `check:sql`, red-team và eval Personal Policy trên cùng CSDL cũng xanh. CI dùng PostgreSQL 16.
