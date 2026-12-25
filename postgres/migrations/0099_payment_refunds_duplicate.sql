-- 0099_payment_refunds_duplicate.sql — Sổ `payment_refunds`: thêm hai lý do và một trạng thái đóng
-- (changelog 0773). Đặc tả: docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md mục ⑦.
--
-- Lý do (`reason`):
--   duplicate_payment   : đơn đã trả bằng một giao dịch khác, khoản này là khoản thừa.
--   manual_match_review : đơn admin khớp tay (không có mã giao dịch ngân hàng để so) ⇒ cần đối chiếu
--                         sao kê, chưa khẳng định phải hoàn.
-- Trạng thái (`status`):
--   not_needed          : đã đối chiếu, KHÔNG phải hoàn. Chỉ từ `needed`, một chiều, và chỉ cho lý do
--                         `manual_match_review`. Ba cột refunded_at/refunded_by/refund_note giữ thời
--                         điểm, người và ghi chú ĐÓNG DÒNG (bắt buộc đủ cả ba) ⇒ báo cáo tiền đã hoàn
--                         phải lọc `status = 'refunded'`, đừng lọc `refunded_at is not null`.
--
-- Tương thích: các CHECK mới là TẬP CHA của CHECK cũ nên mã cũ vẫn ghi/đọc bình thường trong lúc triển
-- khai (deploy áp migration TRƯỚC khi nạp lại server). Khoá: vài câu ALTER trên bảng nhỏ (chỉ khoản
-- tiền lệch, không phải bảng `payments`); chờ khoá quá 5 giây thì bỏ, deploy dừng khi mã cũ vẫn đang
-- chạy, chạy lại được. Lũy đẳng: CHECK đã đủ giá trị thì không drop/add gì.
--
-- Kiểm tra: select conname, pg_get_constraintdef(oid) from pg_constraint
--            where conrelid = 'public.payment_refunds'::regclass and contype = 'c';
--
-- ROLLBACK: chỉ lùi MÃ, GIỮ CHECK và hàm trigger mới (mã cũ không ghi giá trị mới). Lưu ý: màn /admin
-- bản cũ không đọc được danh sách nếu đã có dòng mang lý do hoặc trạng thái mới; dữ liệu vẫn nguyên,
-- xem bằng:
--   select * from public.payment_refunds where status = 'needed';
-- Chỉ thu hẹp khi KHÔNG có dòng nào mang giá trị mới (sổ kiểm toán cấm sửa/xoá dòng; có dòng thì câu
-- dưới tự báo lỗi 23514 và không đổi gì):
--   alter table public.payment_refunds
--     drop constraint payment_refunds_reason_check,
--     add constraint payment_refunds_reason_check
--       check (reason in ('cancelled_by_user', 'account_deleted')),
--     drop constraint payment_refunds_status_check,
--     add constraint payment_refunds_status_check check (status in ('needed', 'refunded')),
--     drop constraint payment_refunds_refunded_fields_check,
--     add constraint payment_refunds_refunded_fields_check check (
--       (status = 'needed' and refunded_at is null and refunded_by is null and refund_note is null)
--       or (status = 'refunded' and refunded_at is not null and refunded_by is not null
--             and refund_note is not null));
-- rồi chạy lại câu `create or replace function public.payment_refunds_guard()` ở 0090.

set local lock_timeout = '5s';

-- ── 1. Lý do ──────────────────────────────────────────────────────────────────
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

-- ── 2. Trạng thái `not_needed` ────────────────────────────────────────────────
do $$
declare
  status_attnum smallint;
  ck record;
  is_wide boolean := false;
begin
  select attnum into strict status_attnum
    from pg_attribute
   where attrelid = 'public.payment_refunds'::regclass and attname = 'status' and not attisdropped;

  for ck in
    select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where conrelid = 'public.payment_refunds'::regclass
       and contype = 'c'
       and conkey = array[status_attnum]
  loop
    if ck.def like '%''not_needed''%' then
      is_wide := true;
    else
      execute format('alter table public.payment_refunds drop constraint %I', ck.conname);
    end if;
  end loop;

  if not is_wide then
    alter table public.payment_refunds
      add constraint payment_refunds_status_check
      check (status in ('needed', 'refunded', 'not_needed'));
  end if;
end;
$$;

-- Đóng dòng kiểu nào cũng phải đủ thời điểm + người + ghi chú; `not_needed` chỉ dành cho khoản cần đối
-- chiếu (ràng buộc này đặt tên tường minh ở 0090 nên tìm theo tên).
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.payment_refunds'::regclass
       and conname = 'payment_refunds_refunded_fields_check'
       and pg_get_constraintdef(oid) like '%''not_needed''%'
  ) then
    alter table public.payment_refunds
      drop constraint if exists payment_refunds_refunded_fields_check,
      add constraint payment_refunds_refunded_fields_check check (
        (status = 'needed' and refunded_at is null and refunded_by is null and refund_note is null)
        or (
          (status = 'refunded' or (status = 'not_needed' and reason = 'manual_match_review'))
          and refunded_at is not null and refunded_by is not null and refund_note is not null
        )
      );
  end if;
end;
$$;

-- Như 0090, thêm đúng một đường chuyển: needed → not_needed. Dòng đã đóng vẫn cấm mọi sửa đổi.
create or replace function public.payment_refunds_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op <> 'UPDATE' then
    raise exception 'public.payment_refunds là sổ kiểm toán: cấm %', tg_op;
  end if;
  if old.status <> 'needed' or new.status not in ('refunded', 'not_needed')
     or new.id <> old.id
     or new.payment_id <> old.payment_id
     or new.provider <> old.provider
     or new.provider_txn_id <> old.provider_txn_id
     or new.amount_vnd <> old.amount_vnd
     or new.reason <> old.reason
     or new.gateway is distinct from old.gateway
     or new.reference_code is distinct from old.reference_code
     or new.receiving_account is distinct from old.receiving_account
     or new.transaction_date is distinct from old.transaction_date
     or new.received_at <> old.received_at then
    raise exception 'public.payment_refunds: chỉ được chuyển needed → refunded hoặc needed → not_needed';
  end if;
  return new;
end;
$$;
