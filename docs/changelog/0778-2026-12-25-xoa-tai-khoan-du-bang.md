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
- **Xoá tài khoản tự chạy lại khi Postgres huỷ transaction** (`40P01`, `40001`): tối đa 3 lần chạy lại
  trên transaction mới, chờ ngắn có ngẫu nhiên, log chỉ ghi mã lỗi và số lần. Trước đây đồng bộ tiến độ
  hoặc hai lượt chat bắt đầu đúng lúc xoá làm lệnh xoá bị huỷ, client nhận 500 (lỗi có từ trước đợt này).
  Mọi việc của `deleteAccount` nằm trong transaction nên chạy lại không làm gì hai lần.
- **CI:** job `sql-prepare` chạy thêm năm test cần Postgres thật: xoá tài khoản, xoá dữ liệu Personal OS,
  thẻ hôm nay, hai lần đồng bộ tiến độ cùng lúc, xoá khi còn yêu cầu đang chạy.
  `ci-workflow-policy.test.ts` đỏ nếu job nêu một tệp test không tồn tại.
- Cập nhật bảng liệt kê trong đặc tả `docs/specs/2026-10-08-xoa-tai-khoan-va-xuat-du-lieu.md`.

## Còn treo

- Chạy lại chỉ cứu lệnh xoá. Nếu Postgres chọn huỷ yêu cầu kia (đồng bộ tiến độ, bắt đầu lượt chat) thì
  yêu cầu đó lỗi như trước; tài khoản đang bị xoá nên không mất gì.

## Kiểm chứng

- Test viết trước, đỏ trên mã cũ (`deadlock detected`) rồi xanh. Đặt mục mới sau `daily_usage` thì ca
  hoàn lượt chen giữa và ca thứ tự đỏ.
- PostgreSQL 17.10 thật, áp đủ migration: các tệp tích hợp của job, 3 lượt đều xanh sau `check:sql`,
  red-team và eval Personal Policy trên cùng CSDL. CI dùng PostgreSQL 16.
