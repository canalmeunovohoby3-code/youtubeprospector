-- Impede execuções simultâneas duplicadas de pesquisa para o mesmo usuário/tipo/escopo (canal ou busca sem canal).
-- Necessária para tornar atômica a proteção contra concorrência no Radar/Mapa (o check prévio na Edge Function não é atômico).

-- Recupera eventuais execuções antigas travadas em "running" antes de criar o índice (não remove registros).
update public.research_runs
set
  status = 'failed',
  error_message = coalesce(error_message, 'Execução interrompida por inatividade antes da conclusão.'),
  completed_at = coalesce(completed_at, now())
where status = 'running'
  and started_at < now() - interval '15 minutes';

create unique index if not exists research_runs_one_running_per_scope_idx
  on public.research_runs (
    user_id,
    kind,
    coalesce(channel_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  where status = 'running';
