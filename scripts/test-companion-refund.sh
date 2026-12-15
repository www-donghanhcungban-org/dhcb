#!/usr/bin/env bash
# PostgreSQL 16 cục bộ. Chỉ dùng cụm tạm với cổng loopback và mật khẩu dùng một lần.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD PGPASSFILE
tmp=$(mktemp -d)
export PGHOST=127.0.0.1 PGPORT=$((49000 + RANDOM % 12000)) PGUSER=postgres PGDATABASE=postgres
cleanup() {
  if [[ -e "$tmp/db/postmaster.pid" ]]; then
    pg_ctl -D "$tmp/db" -m fast -w stop || return 1
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
openssl rand -hex 24 > "$tmp/pass"
export PGPASSWORD
PGPASSWORD=$(cat "$tmp/pass")
initdb -D "$tmp/db" -U postgres -A scram-sha-256 --pwfile="$tmp/pass" --no-locale -E UTF8 > /dev/null
pg_ctl -D "$tmp/db" -o "-h 127.0.0.1 -k '' -p $PGPORT" -l "$tmp/server.log" -w start || { cat "$tmp/server.log"; exit 1; }
query() { psql -XAtq -v ON_ERROR_STOP=1 "$@"; }
[[ $(query -c 'show data_directory') == "$tmp/db" ]]
query <<'SQL'
create table public.users(id uuid primary key);
create table public.daily_usage (
  user_id uuid references public.users(id), day text, subject text,
  chat_count integer not null, primary key(user_id,day,subject)
);
SQL
query -f postgres/migrations/0098_companion_pending_usage.sql
user_id=$(query -c 'insert into users values(gen_random_uuid()) returning id')
turn=$(query -c "insert into companion_pending_usage(turn_id,user_id,day,subject)
  values(gen_random_uuid(),'$user_id','2026-12-15','english') returning turn_id")
query -c "insert into daily_usage values('$user_id','2026-12-15','english',3),
  ('$user_id','2026-12-16','english',7)"
pg_ctl -D "$tmp/db" -l "$tmp/server.log" -w restart
[[ $(query -c 'select count(*) from companion_pending_usage') == 1 ]]
[[ $(query -c "select finish_companion_usage(gen_random_uuid(),'$turn',true)") == f ]]
refund="select finish_companion_usage('$user_id','$turn',true)"
pids=()
for i in {1..12}; do
  query -c "$refund" >"$tmp/result-$i" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ $(grep -hx t "$tmp"/result-* | wc -l) -eq 1 ]]
[[ $(query -c "$refund") == f ]]
[[ $(query -c 'select chat_count from daily_usage order by day') == $'2\n7' ]]
[[ $(query -c 'select count(*) from companion_pending_usage') == 0 ]]
echo 'Đạt kiểm tra khởi động lại, sai chủ, 12 yêu cầu hoàn đồng thời và thử lại.'
