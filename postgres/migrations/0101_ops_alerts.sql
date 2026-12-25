-- 0101_ops_alerts.sql — Cảnh báo sự cố tới chủ dự án (changelog 0782).
-- Đặc tả: docs/specs/2026-12-25-canh-bao-su-co-toi-chu-du-an.md
--
-- Ba bảng mới trong schema `platform`, KHÔNG chứa dữ liệu người dùng (chỉ số đếm, mã lý do, mốc giờ):
--   ai_call_outcomes : số lượt gọi AI theo khung 5 phút, nhà cung cấp, bậc model và loại kết quả.
--                      Giữ 7 ngày.
--   ops_alert_runner : MỘT dòng, vừa là lịch vừa là khoá: tiến trình nào giành được dòng thì kiểm lượt đó.
--   ops_incidents    : trạng thái từng loại sự cố và mốc đã gửi thư, còn nguyên qua khởi động lại.
--
-- Chỉ thêm bảng, mã cũ không đọc tới. Lũy đẳng, chạy lại vô hại.
-- Kiểm tra: select * from platform.ops_alert_runner; select * from platform.ops_incidents;
--
-- ROLLBACK: lùi mã là đủ, giữ bảng lại vô hại. Muốn gỡ hẳn (sau khi đã lùi mã):
--   drop table if exists platform.ops_incidents, platform.ops_alert_runner, platform.ai_call_outcomes;
--   delete from public._schema_migrations where filename = '0101_ops_alerts.sql';

create schema if not exists platform;

create table if not exists platform.ai_call_outcomes (
  bucket   timestamptz not null,
  provider text not null check (provider in ('anthropic', 'groq', 'gemini')),
  -- Bậc model Claude; 'probe' = lời gọi kiểm khoá miễn phí; '' = nhà cung cấp không chia bậc. Xét riêng từng bậc để bậc này không che bậc kia.
  tier     text not null default '' check (tier in ('', 'fast', 'smart', 'offers', 'probe')),
  outcome  text not null
           check (outcome in ('ok', 'key', 'permission', 'credit', 'transient', 'error')),
  calls    integer not null check (calls > 0),
  last_at  timestamptz not null,
  primary key (bucket, provider, tier, outcome)
);

create table if not exists platform.ops_alert_runner (
  id               smallint primary key default 1 check (id = 1),
  next_run_at      timestamptz not null default now(),
  owner            uuid,
  last_finished_at timestamptz,
  mail_failures    integer not null default 0,
  mail_retry_at    timestamptz
);
insert into platform.ops_alert_runner (id) values (1) on conflict (id) do nothing;

create table if not exists platform.ops_incidents (
  kind                 text primary key check (kind in ('primary_ai', 'all_ai', 'ai_budget', 'backup')),
  is_open              boolean not null default false,
  reason               text,
  -- Các bậc model đã gây sự cố và chưa hồi phục (chỉ loại primary_ai).
  tiers                text[] not null default '{}',
  opened_at            timestamptz,
  -- Giờ của lượt lỗi cuối, không phải giờ kiểm.
  last_bad_at          timestamptz,
  last_good_at         timestamptz,
  last_checked_at      timestamptz not null,
  resolved_at          timestamptz,
  last_notified_at     timestamptz,
  -- Nội dung đã báo, mỗi thư một phần tử, tính từ thư nhắc gần nhất: không báo lại điều đã báo.
  notified             text[] not null default '{}',
  resolved_notified_at timestamptz,
  -- Số lần tái phát liên tiếp trong 24 giờ sau hồi phục: càng nhiều thì càng phải yên lâu mới đóng.
  repeats              smallint not null default 0,
  check (not is_open or (reason is not null and opened_at is not null))
);
