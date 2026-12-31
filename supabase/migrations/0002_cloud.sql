-- Templates, background renders and alert subscriptions. Only the server (service role) reads or writes.
create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  spec jsonb not null,
  sizes text[] not null default '{feed}',
  morning boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.renders (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid references public.recipes on delete set null,
  name text not null,
  spec jsonb,
  size text not null,
  status text not null default 'queued',
  path text,
  bytes bigint,
  note text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create table if not exists public.push_subs (
  endpoint text primary key,
  sub jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.recipes enable row level security;
alter table public.renders enable row level security;
alter table public.push_subs enable row level security;
revoke all on public.recipes, public.renders, public.push_subs from anon, authenticated;
create index if not exists renders_created on public.renders (created_at desc);
insert into storage.buckets (id, name, public, file_size_limit) values ('renders', 'renders', false, 52428800) on conflict (id) do nothing;

-- New projects give the service role no table rights by default.
grant select, insert, update, delete on public.recipes, public.renders, public.push_subs to service_role;
