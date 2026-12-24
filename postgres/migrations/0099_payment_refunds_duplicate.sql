-- 0099_payment_refunds_duplicate.sql — Thêm hai lý do vào hàng chờ `payment_refunds` (changelog 0773).
-- Đặc tả: docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md mục ⑦.
--
--   duplicate_payment   : đơn đã trả bằng một giao dịch khác, khoản này là khoản thừa.
--   manual_match_review : đơn admin khớp tay (không có mã giao dịch ngân hàng để so) ⇒ cần đối chiếu
--                         sao kê, chưa khẳng định phải hoàn.
--
-- Tương thích: danh sách mới là TẬP CHA của danh sách cũ nên mã cũ vẫn ghi/đọc bình thường trong lúc
-- triển khai (deploy áp migration TRƯỚC khi nạp lại server). Khoá: một câu ALTER trên bảng nhỏ (chỉ
-- khoản tiền lệch, không phải bảng `payments`); chờ khoá quá 5 giây thì bỏ, deploy dừng khi mã cũ vẫn
-- đang chạy, chạy lại được. Lũy đẳng: CHECK đã đủ lý do thì không drop/add gì.
--
-- Kiểm tra: select pg_get_constraintdef(oid) from pg_constraint
--            where conrelid = 'public.payment_refunds'::regclass and conname = 'payment_refunds_reason_check';
--
-- ROLLBACK: chỉ lùi MÃ, GIỮ CHECK rộng này (mã cũ không ghi lý do mới). Lưu ý: màn /admin bản cũ không
-- đọc được danh sách nếu đã có dòng mang lý do mới; dữ liệu vẫn nguyên, xem bằng:
--   select * from public.payment_refunds where status = 'needed';
-- Chỉ thu hẹp CHECK khi KHÔNG có dòng nào mang lý do mới (sổ kiểm toán cấm sửa/xoá dòng):
--   alter table public.payment_refunds
--     drop constraint payment_refunds_reason_check,
--     add constraint payment_refunds_reason_check
--       check (reason in ('cancelled_by_user', 'account_deleted'));

set local lock_timeout = '5s';

-- CHECK tạo inline ở 0090 ⇒ Postgres tự đặt tên. Tìm theo CỘT thay vì giả định tên (như 0090).
do $$
declare
  reason_attnum smallint;
  ck record;
  is_wide boolean := false;
begin
  select attnum into strict reason_attnum
    from pg_attribute
   where attrelid = 'public.payment_refunds'::regclass and attname = 'reason' and not attisdropped;

  for ck in
    select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where conrelid = 'public.payment_refunds'::regclass
       and contype = 'c'
       and conkey = array[reason_attnum]
  loop
    if ck.def like '%''duplicate_payment''%' and ck.def like '%''manual_match_review''%' then
      is_wide := true;
    else
      execute format('alter table public.payment_refunds drop constraint %I', ck.conname);
    end if;
  end loop;

  if not is_wide then
    alter table public.payment_refunds
      add constraint payment_refunds_reason_check
      check (reason in ('cancelled_by_user', 'account_deleted', 'duplicate_payment', 'manual_match_review'));
  end if;
end;
$$;
