-- Danh sách người đóng góp (docs/specs/2026-12-26-danh-sach-dong-gop.md). CHỈ THÊM, lũy đẳng.
-- display_name là tên ĐÃ CHE (vd "N*** A***"); không lưu tên thật hay nội dung chuyển khoản.
-- Lùi: deploy lại mã cũ; bảng để lại không ảnh hưởng gì.
create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  provider_txn_id text not null unique,
  display_name text,
  amount_vnd integer not null check (amount_vnd > 0),
  hidden boolean not null default false,
  received_at timestamptz not null default now()
);

create index if not exists donations_received_at_idx on public.donations (received_at desc);
