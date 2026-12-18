-- Monitoramento histórico de vídeos encontrados pelo Radar.
-- Migration aditiva: não altera nem remove dados/tabelas existentes.

create table if not exists public.video_monitors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel_id text not null,
  channel_title text,
  youtube_video_id text not null,
  video_title text,
  thumbnail_url text,
  published_at timestamptz,
  duration_seconds integer,
  research_run_id uuid references public.research_runs (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'error')),
  first_seen_at timestamptz not null default now(),
  last_checked_at timestamptz,
  next_check_at timestamptz,
  last_error text,
  error_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, youtube_video_id)
);

create index if not exists video_monitors_user_idx on public.video_monitors (user_id);
create index if not exists video_monitors_due_idx on public.video_monitors (status, next_check_at);
create index if not exists video_monitors_video_idx on public.video_monitors (youtube_video_id);

create table if not exists public.video_snapshots (
  id uuid primary key default gen_random_uuid(),
  video_monitor_id uuid not null references public.video_monitors (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  youtube_video_id text not null,
  views bigint,
  likes bigint,
  comments bigint,
  channel_subscribers bigint,
  captured_at timestamptz not null default now(),
  raw_data jsonb,
  unique (video_monitor_id, captured_at)
);

create index if not exists video_snapshots_monitor_captured_idx
  on public.video_snapshots (video_monitor_id, captured_at desc);
create index if not exists video_snapshots_video_captured_idx
  on public.video_snapshots (youtube_video_id, captured_at desc);
create index if not exists video_snapshots_user_captured_idx
  on public.video_snapshots (user_id, captured_at desc);

alter table public.video_monitors enable row level security;
alter table public.video_snapshots enable row level security;

create policy "video_monitors_own_all" on public.video_monitors
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "video_snapshots_own_all" on public.video_snapshots
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.video_monitors vm
      where vm.id = video_snapshots.video_monitor_id
        and vm.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.video_monitors vm
      where vm.id = video_snapshots.video_monitor_id
        and vm.user_id = (select auth.uid())
    )
  );
