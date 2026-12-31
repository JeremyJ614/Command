-- PIN tries, kept one day. Only the server (service role) can touch this.
create table if not exists public.unlock_attempts (
  id bigint generated always as identity primary key,
  who text not null,
  at timestamptz not null default now()
);
alter table public.unlock_attempts enable row level security;
revoke all on public.unlock_attempts from anon, authenticated;
create index if not exists unlock_attempts_at on public.unlock_attempts (at);

create or replace function public.unlock_attempt(p_who text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from unlock_attempts where at < now() - interval '1 day';
  if (select count(*) from unlock_attempts where who = p_who and at > now() - interval '15 minutes') >= 8
     or (select count(*) from unlock_attempts where at > now() - interval '1 hour') >= 60 then
    return false;
  end if;
  insert into unlock_attempts (who) values (p_who);
  return true;
end $$;
revoke all on function public.unlock_attempt(text) from public, anon, authenticated;
grant execute on function public.unlock_attempt(text) to service_role;
