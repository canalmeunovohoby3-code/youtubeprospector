-- ============================================================================
-- YouTube Prospector — Fase 2 (demais módulos)
-- Campos adicionais em content_ideas para favoritos e análise fundamentada da IA.
-- Nenhuma tabela existente é recriada e as políticas RLS atuais continuam válidas.
-- ============================================================================

alter table public.content_ideas
  add column if not exists is_favorite boolean not null default false,
  add column if not exists analysis jsonb;

create index if not exists content_ideas_user_favorite_idx
  on public.content_ideas (user_id, is_favorite)
  where is_favorite = true;
