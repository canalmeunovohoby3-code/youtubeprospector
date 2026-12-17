-- ============================================================================
-- YouTube Intelligence — credenciais do YouTube no Supabase Vault
-- ============================================================================
-- Expande a whitelist das funções de acesso ao Vault para incluir:
--   youtube_api_key
--   youtube_oauth_client_id
--   youtube_oauth_client_secret
--   youtube_oauth_refresh_token
--
-- As assinaturas, o isolamento (somente service_role) e os privilégios são
-- idênticos aos da migração 20261217000002. Nenhuma tabela ou política RLS
-- é alterada.
-- ============================================================================

create or replace function public.integration_secret_set(p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_value text := btrim(coalesce(p_value, ''));
begin
  if p_name is null or p_name not in (
    'deepseek_api_key',
    'firecrawl_api_key_1',
    'firecrawl_api_key_2',
    'firecrawl_api_key_3',
    'firecrawl_api_key_4',
    'firecrawl_api_key_5',
    'firecrawl_api_key_6',
    'youtube_api_key',
    'youtube_oauth_client_id',
    'youtube_oauth_client_secret',
    'youtube_oauth_refresh_token'
  ) then
    raise exception 'invalid_secret_name' using errcode = '22023';
  end if;

  if length(v_value) < 8 or length(v_value) > 512 or v_value ~ '[[:space:]]' then
    raise exception 'invalid_secret_value' using errcode = '22023';
  end if;

  select s.id into v_id
  from vault.secrets s
  where s.name = p_name
  limit 1;

  if v_id is null then
    perform vault.create_secret(v_value, p_name, 'YouTube Intelligence - integration key');
  else
    perform vault.update_secret(v_id, v_value);
  end if;
end;
$$;

create or replace function public.integration_secret_get(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
begin
  if p_name is null or p_name not in (
    'deepseek_api_key',
    'firecrawl_api_key_1',
    'firecrawl_api_key_2',
    'firecrawl_api_key_3',
    'firecrawl_api_key_4',
    'firecrawl_api_key_5',
    'firecrawl_api_key_6',
    'youtube_api_key',
    'youtube_oauth_client_id',
    'youtube_oauth_client_secret',
    'youtube_oauth_refresh_token'
  ) then
    raise exception 'invalid_secret_name' using errcode = '22023';
  end if;

  select d.decrypted_secret into v_secret
  from vault.decrypted_secrets d
  where d.name = p_name
  limit 1;

  return v_secret;
end;
$$;

create or replace function public.integration_secret_status()
returns table (key_name text, configured boolean)
language sql
security definer
set search_path = ''
as $$
  with allowed(name) as (
    values
      ('deepseek_api_key'),
      ('firecrawl_api_key_1'),
      ('firecrawl_api_key_2'),
      ('firecrawl_api_key_3'),
      ('firecrawl_api_key_4'),
      ('firecrawl_api_key_5'),
      ('firecrawl_api_key_6'),
      ('youtube_api_key'),
      ('youtube_oauth_client_id'),
      ('youtube_oauth_client_secret'),
      ('youtube_oauth_refresh_token')
  )
  select
    a.name as key_name,
    exists (select 1 from vault.secrets s where s.name = a.name) as configured
  from allowed a
  order by a.name;
$$;

create or replace function public.integration_secret_delete(p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_name is null or p_name not in (
    'deepseek_api_key',
    'firecrawl_api_key_1',
    'firecrawl_api_key_2',
    'firecrawl_api_key_3',
    'firecrawl_api_key_4',
    'firecrawl_api_key_5',
    'firecrawl_api_key_6',
    'youtube_api_key',
    'youtube_oauth_client_id',
    'youtube_oauth_client_secret',
    'youtube_oauth_refresh_token'
  ) then
    raise exception 'invalid_secret_name' using errcode = '22023';
  end if;

  delete from vault.secrets s where s.name = p_name;
end;
$$;

revoke all on function public.integration_secret_set(text, text) from public, anon, authenticated;
revoke all on function public.integration_secret_get(text) from public, anon, authenticated;
revoke all on function public.integration_secret_status() from public, anon, authenticated;
revoke all on function public.integration_secret_delete(text) from public, anon, authenticated;

grant execute on function public.integration_secret_set(text, text) to service_role;
grant execute on function public.integration_secret_get(text) to service_role;
grant execute on function public.integration_secret_status() to service_role;
grant execute on function public.integration_secret_delete(text) to service_role;
