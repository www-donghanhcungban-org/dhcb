-- 0103: thời điểm đồng ý điều khoản + huỷ nhận thư nhắc học. Chỉ thêm, lũy đẳng.
alter table public.users add column if not exists terms_accepted_at timestamptz;

alter table public.email_reminders
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid(),
  add column if not exists unsubscribed_at timestamptz;

create unique index if not exists email_reminders_unsubscribe_token_key
  on public.email_reminders (unsubscribe_token);

-- Hàng mới tạo lúc cấp mã (trước khi gửi) chưa có lần gửi nào.
alter table public.email_reminders alter column last_sent_at drop not null;
