-- Modelo NÃO executado automaticamente pela aplicação.
-- Pré-requisitos (verificar no Supabase Dashboard antes de aplicar):
--   1. Extensões pg_cron e pg_net habilitadas no projeto.
--   2. Edge Function radar-monitor publicada com verify_jwt=false (protegida pelo header x-cron-secret).
--   3. Secret RADAR_MONITOR_SECRET configurado nas Edge Functions.
--   4. Secret CRON_MONITOR_SECRET no Vault igual ao RADAR_MONITOR_SECRET.
--
-- Exemplo de criação do secret no Vault (executar manualmente no SQL Editor):
--   select vault.create_secret('<mesmo-valor-de-RADAR_MONITOR_SECRET>', 'cron_monitor_secret');
--
-- Agendamento a cada 3 horas (UTC). Ajuste o project-ref/URL se necessário.

select cron.schedule(
  'radar-monitor-3h',
  '0 */3 * * *',
  $$
  select net.http_post(
    url := 'https://tcrruqmeugtffyuokaor.supabase.co/functions/v1/radar-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_monitor_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) as request_id;
  $$
);
