-- 0100_payment_refunds_underpaid_late.sql — Sổ `payment_refunds`: thêm hai lý do "cần đối chiếu" cho
-- khoản chuyển thiếu và chuyển muộn (changelog 0777).
-- Đặc tả: docs/specs/2026-10-09-huy-don-cho-de-xoa-tai-khoan.md mục ⑧.
--
-- Lý do (`reason`):
--   underpaid_review : khoản về ít hơn số tiền đơn. Không cấp gói, không cộng dồn, đơn giữ `pending`.
--   late_review      : khoản về sau hạn trả của đơn và ân hạn 24 giờ (gồm cả khoản vừa muộn vừa thiếu).
-- Trạng thái `not_needed` (0099) nay dùng được cho cả ba lý do cần đối chiếu: `manual_match_review`,
-- `underpaid_review`, `late_review`. Danh sách này trong mã: `REFUND_REVIEW_REASONS`
-- (packages/core-contracts/paymentCancel.ts), có test canh hai nơi khớp nhau.
--
-- Tương thích: các CHECK mới là TẬP CHA của CHECK ở 0099 nên mã cũ vẫn ghi/đọc bình thường trong lúc
-- triển khai (deploy áp migration TRƯỚC khi nạp lại server). Hàm trigger không đổi. Khoá: vài câu ALTER
-- trên bảng nhỏ (chỉ khoản tiền lệch, không phải bảng `payments`); chờ khoá quá 5 giây thì bỏ, deploy
-- dừng khi mã cũ vẫn đang chạy, chạy lại được. Lũy đẳng: CHECK đã đủ giá trị thì không drop/add gì.
-- Khoản thiếu/muộn về TRƯỚC đợt này không được bổ sung: không có dữ liệu trong CSDL để dựng lại.
--
-- Kiểm tra: select conname, pg_get_constraintdef(oid) from pg_constraint
--            where conrelid = 'public.payment_refunds'::regclass and contype = 'c';
--
-- ROLLBACK: chỉ lùi MÃ, GIỮ CHECK mới (mã cũ không ghi giá trị mới). Lưu ý: màn /admin bản cũ không đọc
-- được danh sách nếu đã có dòng mang lý do mới; dữ liệu vẫn nguyên, xem bằng:
--   select * from public.payment_refunds where status = 'needed';
-- Chỉ thu hẹp khi KHÔNG có dòng nào mang lý do mới (sổ kiểm toán cấm sửa/xoá dòng; có dòng thì câu dưới
-- tự báo lỗi 23514 và không đổi gì):
--   alter table public.payment_refunds
--     drop constraint payment_refunds_reason_check,
--     add constraint payment_refunds_reason_check check (reason in
--       ('cancelled_by_user', 'account_deleted', 'duplicate_payment', 'manual_match_review')),
--     drop constraint payment_refunds_refunded_fields_check,
--     add constraint payment_refunds_refunded_fields_check check (
--       (status = 'needed' and refunded_at is null and refunded_by is null and refund_note is null)
--       or ((status = 'refunded' or (status = 'not_needed' and reason = 'manual_match_review'))
--             and refunded_at is not null and refunded_by is not null and refund_note is not null));
-- rồi xoá dòng theo dõi, nếu không lần triển khai sau KHÔNG áp lại tệp này:
--   delete from public._schema_migrations
--    where filename = '0100_payment_refunds_underpaid_late.sql';

set local lock_timeout = '5s';

-- ── 1. Lý do ──────────────────────────────────────────────────────────────────
-- Tìm CHECK theo CỘT thay vì giả định tên (như 0090, 0099).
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
    if ck.def like '%''underpaid_review''%' and ck.def like '%''late_review''%' then
      is_wide := true;
    else
      execute format('alter table public.payment_refunds drop constraint %I', ck.conname);
    end if;
  end loop;

  if not is_wide then
    alter table public.payment_refunds
      add constraint payment_refunds_reason_check
      check (reason in ('cancelled_by_user', 'account_deleted', 'duplicate_payment',
                        'manual_match_review', 'underpaid_review', 'late_review'));
  end if;
end;
$$;

-- ── 2. `not_needed` cho cả ba lý do cần đối chiếu ─────────────────────────────
-- Đóng dòng kiểu nào cũng phải đủ thời điểm + người + ghi chú (ràng buộc đặt tên tường minh ở 0090).
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.payment_refunds'::regclass
       and conname = 'payment_refunds_refunded_fields_check'
       and pg_get_constraintdef(oid) like '%''underpaid_review''%'
       and pg_get_constraintdef(oid) like '%''late_review''%'
  ) then
    alter table public.payment_refunds
      drop constraint if exists payment_refunds_refunded_fields_check,
      add constraint payment_refunds_refunded_fields_check check (
        (status = 'needed' and refunded_at is null and refunded_by is null and refund_note is null)
        or (
          (
            status = 'refunded'
            or (
              status = 'not_needed'
              and reason in ('manual_match_review', 'underpaid_review', 'late_review')
            )
          )
          and refunded_at is not null and refunded_by is not null and refund_note is not null
        )
      );
  end if;
end;
$$;
