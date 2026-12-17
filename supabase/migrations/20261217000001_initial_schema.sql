-- ============================================================================
-- YouTube Intelligence — Fase 1: Fundação
-- Esquema inicial, índices, isolamento por usuário (RLS) e trigger de perfil.
-- Aplique com: supabase db push   (ou cole no SQL Editor do painel Supabase)
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Funções utilitárias
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- Cria automaticamente o profile quando um usuário se cadastra no Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Usuários (perfil e preferências do workspace)
-- ----------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Canais cadastrados (próprios ou concorrentes)
-- ----------------------------------------------------------------------------
create table public.channels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  youtube_channel_id text,
  title text not null,
  handle text,
  url text,
  description text,
  thumbnail_url text,
  niche text,
  is_owned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index channels_user_youtube_channel_idx
  on public.channels (user_id, youtube_channel_id)
  where youtube_channel_id is not null;
create index channels_user_id_idx on public.channels (user_id);

-- ----------------------------------------------------------------------------
-- 3. Configurações por canal
-- ----------------------------------------------------------------------------
create table public.channel_settings (
  channel_id uuid primary key references public.channels (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_audience text,
  content_pillars text[] not null default '{}',
  language text not null default 'pt-BR',
  tone text,
  target_duration_minutes integer check (target_duration_minutes is null or target_duration_minutes > 0),
  monetization_goal text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index channel_settings_user_id_idx on public.channel_settings (user_id);

-- ----------------------------------------------------------------------------
-- 4. Pesquisas realizadas (Radar de Mercado)
-- ----------------------------------------------------------------------------
create table public.research_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel_id uuid references public.channels (id) on delete set null,
  kind text not null check (kind in ('niche_scan', 'keyword_scan', 'outlier_scan', 'opportunity_scan', 'competitor_scan')),
  query text not null,
  parameters jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed')),
  summary text,
  result jsonb,
  model text,
  input_tokens integer,
  output_tokens integer,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index research_runs_user_created_idx on public.research_runs (user_id, created_at desc);
create index research_runs_channel_id_idx on public.research_runs (channel_id);

-- ----------------------------------------------------------------------------
-- 5. Auditorias de canais
-- ----------------------------------------------------------------------------
create table public.audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed')),
  summary text,
  findings jsonb,
  recommendations jsonb,
  model text,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index audits_user_created_idx on public.audits (user_id, created_at desc);
create index audits_channel_id_idx on public.audits (channel_id);

-- ----------------------------------------------------------------------------
-- 6. Projetos de vídeo
-- ----------------------------------------------------------------------------
create table public.video_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel_id uuid references public.channels (id) on delete set null,
  title text not null,
  format text not null default 'long_form' check (format in ('long_form', 'short', 'series', 'live', 'podcast')),
  content_type text,
  niche text,
  target_keyword text,
  status text not null default 'draft' check (status in (
    'draft', 'research', 'strategy', 'script', 'storyboard', 'ready', 'scheduled', 'published', 'archived'
  )),
  hook text,
  strategy jsonb,
  planned_publish_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index video_projects_user_created_idx on public.video_projects (user_id, created_at desc);
create index video_projects_channel_id_idx on public.video_projects (channel_id);
create index video_projects_planned_publish_idx on public.video_projects (user_id, planned_publish_at);

-- ----------------------------------------------------------------------------
-- 7. Ideias de conteúdo
-- ----------------------------------------------------------------------------
create table public.content_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel_id uuid references public.channels (id) on delete set null,
  research_run_id uuid references public.research_runs (id) on delete set null,
  title text not null,
  hook text,
  angle text,
  rationale text,
  opportunity_score numeric(5, 2) check (opportunity_score is null or (opportunity_score >= 0 and opportunity_score <= 100)),
  status text not null default 'backlog' check (status in ('backlog', 'evaluating', 'approved', 'rejected', 'converted')),
  source text not null default 'manual' check (source in ('manual', 'ai_research', 'ai_opportunity')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index content_ideas_user_status_idx on public.content_ideas (user_id, status);
create index content_ideas_channel_id_idx on public.content_ideas (channel_id);
create index content_ideas_research_run_id_idx on public.content_ideas (research_run_id);

-- ----------------------------------------------------------------------------
-- 8. Roteiros
-- ----------------------------------------------------------------------------
create table public.scripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.video_projects (id) on delete cascade,
  version integer not null default 1 check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'review', 'approved', 'archived')),
  title text,
  hook text,
  outline jsonb,
  body text,
  estimated_duration_seconds integer check (estimated_duration_seconds is null or estimated_duration_seconds > 0),
  seo jsonb,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, version)
);

create index scripts_user_id_idx on public.scripts (user_id);
create index scripts_project_id_idx on public.scripts (project_id);

-- ----------------------------------------------------------------------------
-- 9. Cenas e prompts de imagem (Storyboard)
-- ----------------------------------------------------------------------------
create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  script_id uuid not null references public.scripts (id) on delete cascade,
  position integer not null check (position > 0),
  narration text not null,
  visual_description text,
  image_prompt text,
  negative_prompt text,
  camera_notes text,
  duration_seconds integer check (duration_seconds is null or duration_seconds > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (script_id, position)
);

create index scenes_user_id_idx on public.scenes (user_id);
create index scenes_script_id_idx on public.scenes (script_id);

-- ----------------------------------------------------------------------------
-- 10. Monitoramento de canais + snapshots
-- ----------------------------------------------------------------------------
create table public.channel_monitors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel_id uuid not null unique references public.channels (id) on delete cascade,
  frequency text not null default 'weekly' check (frequency in ('daily', 'weekly', 'monthly', 'manual')),
  is_active boolean not null default true,
  last_checked_at timestamptz,
  next_check_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index channel_monitors_user_id_idx on public.channel_monitors (user_id);
create index channel_monitors_channel_id_idx on public.channel_monitors (channel_id);

create table public.channel_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  monitor_id uuid not null references public.channel_monitors (id) on delete cascade,
  captured_at timestamptz not null default now(),
  metrics jsonb not null default '{}'::jsonb,
  raw_data jsonb
);

create index channel_snapshots_monitor_captured_idx on public.channel_snapshots (monitor_id, captured_at desc);
create index channel_snapshots_user_id_idx on public.channel_snapshots (user_id);

-- ----------------------------------------------------------------------------
-- 11. Configurações de integrações (não contém segredos)
-- ----------------------------------------------------------------------------
create table public.integration_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  provider text not null check (provider in ('deepseek', 'firecrawl', 'youtube_data', 'youtube_analytics')),
  is_enabled boolean not null default true,
  model text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create index integration_configs_user_id_idx on public.integration_configs (user_id);

-- ----------------------------------------------------------------------------
-- 12. Histórico de operações
-- ----------------------------------------------------------------------------
create table public.operation_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  action text not null,
  entity_type text,
  entity_id uuid,
  status text not null default 'success' check (status in ('success', 'error', 'info')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index operation_logs_user_created_idx on public.operation_logs (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- Triggers de updated_at
-- ----------------------------------------------------------------------------
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger channels_set_updated_at before update on public.channels
  for each row execute function public.set_updated_at();
create trigger channel_settings_set_updated_at before update on public.channel_settings
  for each row execute function public.set_updated_at();
create trigger video_projects_set_updated_at before update on public.video_projects
  for each row execute function public.set_updated_at();
create trigger content_ideas_set_updated_at before update on public.content_ideas
  for each row execute function public.set_updated_at();
create trigger scripts_set_updated_at before update on public.scripts
  for each row execute function public.set_updated_at();
create trigger scenes_set_updated_at before update on public.scenes
  for each row execute function public.set_updated_at();
create trigger channel_monitors_set_updated_at before update on public.channel_monitors
  for each row execute function public.set_updated_at();
create trigger integration_configs_set_updated_at before update on public.integration_configs
  for each row execute function public.set_updated_at();

-- Trigger de criação de perfil para novos usuários do Auth.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ============================================================================
-- Regra geral:
--   * toda linha pertence a um usuário (user_id = auth.uid());
--   * tabelas filhas também verificam a posse do registro pai;
--   * usuários anônimos não possuem nenhuma política (acesso negado).
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.channels enable row level security;
alter table public.channel_settings enable row level security;
alter table public.research_runs enable row level security;
alter table public.audits enable row level security;
alter table public.video_projects enable row level security;
alter table public.content_ideas enable row level security;
alter table public.scripts enable row level security;
alter table public.scenes enable row level security;
alter table public.channel_monitors enable row level security;
alter table public.channel_snapshots enable row level security;
alter table public.integration_configs enable row level security;
alter table public.operation_logs enable row level security;

-- profiles: cada usuário lê/cria/edita apenas o próprio perfil.
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- channels
create policy "channels_own_all" on public.channels
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- channel_settings (pertence ao canal)
create policy "channel_settings_own_all" on public.channel_settings
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channels c
      where c.id = channel_settings.channel_id
        and c.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channels c
      where c.id = channel_settings.channel_id
        and c.user_id = (select auth.uid())
    )
  );

-- research_runs
create policy "research_runs_own_all" on public.research_runs
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and (
      channel_id is null
      or exists (
        select 1 from public.channels c
        where c.id = research_runs.channel_id
          and c.user_id = (select auth.uid())
      )
    )
  )
  with check (
    (select auth.uid()) = user_id
    and (
      channel_id is null
      or exists (
        select 1 from public.channels c
        where c.id = research_runs.channel_id
          and c.user_id = (select auth.uid())
      )
    )
  );

-- audits
create policy "audits_own_all" on public.audits
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channels c
      where c.id = audits.channel_id
        and c.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channels c
      where c.id = audits.channel_id
        and c.user_id = (select auth.uid())
    )
  );

-- video_projects
create policy "video_projects_own_all" on public.video_projects
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and (
      channel_id is null
      or exists (
        select 1 from public.channels c
        where c.id = video_projects.channel_id
          and c.user_id = (select auth.uid())
      )
    )
  )
  with check (
    (select auth.uid()) = user_id
    and (
      channel_id is null
      or exists (
        select 1 from public.channels c
        where c.id = video_projects.channel_id
          and c.user_id = (select auth.uid())
      )
    )
  );

-- content_ideas
create policy "content_ideas_own_all" on public.content_ideas
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and (
      channel_id is null
      or exists (
        select 1 from public.channels c
        where c.id = content_ideas.channel_id
          and c.user_id = (select auth.uid())
      )
    )
    and (
      research_run_id is null
      or exists (
        select 1 from public.research_runs r
        where r.id = content_ideas.research_run_id
          and r.user_id = (select auth.uid())
      )
    )
  )
  with check (
    (select auth.uid()) = user_id
    and (
      channel_id is null
      or exists (
        select 1 from public.channels c
        where c.id = content_ideas.channel_id
          and c.user_id = (select auth.uid())
      )
    )
    and (
      research_run_id is null
      or exists (
        select 1 from public.research_runs r
        where r.id = content_ideas.research_run_id
          and r.user_id = (select auth.uid())
      )
    )
  );

-- scripts (pertencem ao projeto)
create policy "scripts_own_all" on public.scripts
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.video_projects p
      where p.id = scripts.project_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.video_projects p
      where p.id = scripts.project_id
        and p.user_id = (select auth.uid())
    )
  );

-- scenes (pertencem ao roteiro)
create policy "scenes_own_all" on public.scenes
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.scripts s
      where s.id = scenes.script_id
        and s.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.scripts s
      where s.id = scenes.script_id
        and s.user_id = (select auth.uid())
    )
  );

-- channel_monitors
create policy "channel_monitors_own_all" on public.channel_monitors
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channels c
      where c.id = channel_monitors.channel_id
        and c.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channels c
      where c.id = channel_monitors.channel_id
        and c.user_id = (select auth.uid())
    )
  );

-- channel_snapshots (pertencem ao monitor)
create policy "channel_snapshots_own_all" on public.channel_snapshots
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channel_monitors m
      where m.id = channel_snapshots.monitor_id
        and m.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.channel_monitors m
      where m.id = channel_snapshots.monitor_id
        and m.user_id = (select auth.uid())
    )
  );

-- integration_configs
create policy "integration_configs_own_all" on public.integration_configs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- operation_logs: inserção e leitura próprias; sem update/delete pelo cliente.
create policy "operation_logs_select_own" on public.operation_logs
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "operation_logs_insert_own" on public.operation_logs
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- Privilégios (defesa em profundidade)
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
revoke all on all tables in schema public from anon;
