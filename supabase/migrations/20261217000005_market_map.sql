-- ============================================================================
-- Radar de Mercado — descoberta automática de segmento e concorrentes
-- Reutiliza research_runs; apenas amplia o check de kind para 'channel_map'.
-- ============================================================================

alter table public.research_runs
  drop constraint if exists research_runs_kind_check;

alter table public.research_runs
  add constraint research_runs_kind_check check (kind in (
    'niche_scan',
    'keyword_scan',
    'outlier_scan',
    'opportunity_scan',
    'competitor_scan',
    'channel_map'
  ));
