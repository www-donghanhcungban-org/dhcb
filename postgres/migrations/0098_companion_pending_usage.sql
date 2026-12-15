-- docs/specs/2026-12-15-companion-hoan-luot.md
-- Chỉ giữ lượt chưa kết thúc, không có nội dung. Không hoàn theo tuổi bản ghi.
-- Kiểm tra: select to_regclass('public.companion_pending_usage');
-- Đối soát: select count(*), min(created_at) from public.companion_pending_usage;
-- Quay lui: chạy lại mã trước, giữ bảng và hàm cho tới khi đối soát hết lượt chờ.
create table if not exists public.companion_pending_usage (
  turn_id uuid primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  day text not null,
  subject text not null,
  created_at timestamptz not null default now()
);
create index if not exists companion_pending_usage_user_idx
  on public.companion_pending_usage (user_id);

-- DELETE khóa dòng, chỉ một giao dịch nhận được thông tin gốc. Nếu cập nhật
-- bộ đếm thất bại thì giao dịch khôi phục cả dòng chờ để đối soát.
create or replace function public.finish_companion_usage(
  p_user uuid, p_turn uuid, p_refund boolean
) returns boolean
language plpgsql security invoker set search_path = pg_catalog
as $$
declare
  pending public.companion_pending_usage%rowtype;
begin
  if p_refund is null then raise exception 'Thiếu kết quả lượt'; end if;
  delete from public.companion_pending_usage
    where turn_id = p_turn and user_id = p_user
    returning * into pending;
  if not found then return false; end if;
  if p_refund then
    update public.daily_usage set chat_count = chat_count - 1
      where user_id = p_user and day = pending.day and subject = pending.subject
        and chat_count > 0;
    if not found then raise exception 'Không tìm thấy bộ đếm cần hoàn'; end if;
  end if;
  return true;
end;
$$;
