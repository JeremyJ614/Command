-- What the free-limit meter reads: render-machine seconds, and the database and storage sizes.
create table if not exists public.render_log (
  id bigint generated always as identity primary key,
  seconds integer not null,
  created_at timestamptz not null default now()
);
alter table public.render_log enable row level security;
revoke all on public.render_log from anon, authenticated;
grant select, insert, delete on public.render_log to service_role;

create or replace function public.usage() returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'db', pg_catalog.pg_database_size(pg_catalog.current_database()),
    'storage', coalesce((select sum((metadata->>'size')::bigint) from storage.objects), 0),
    'seconds', coalesce((select sum(seconds) from public.render_log where created_at >= date_trunc('month', now())), 0),
    'renders', (select count(*) from public.render_log where created_at >= date_trunc('month', now()))
  )
$$;
revoke all on function public.usage() from public, anon, authenticated;
grant execute on function public.usage() to service_role;
