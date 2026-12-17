-- ============================================================================
-- YouTube Intelligence — Fase 1 (ajuste): segredos das integrações no Vault
-- ============================================================================
-- As chaves inseridas pela interface (DeepSeek e contas Firecrawl) são
-- armazenadas criptografadas no Supabase Vault. Elas nunca são gravadas em
-- tabelas expostas pela Data API e nunca retornam ao navegador.
--
-- As funções abaixo são as únicas portas de acesso ao Vault e ficam restritas
-- ao service_role (usado exclusivamente pelas Edge Functions). Os nomes
-- permitidos são fixos (whitelist), impedindo leitura de outros segredos.
-- ============================================================================

create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

-- ----------------------------------------------------------------------------
-- Grava ou atualiza uma chave permitida.
-- ----------------------------------------------------------------------------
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
    'firecrawl_api_key_6'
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

-- ----------------------------------------------------------------------------
-- Lê uma chave permitida (retorna NULL se não existir).
-- Uso exclusivo das Edge Functions via service_role.
-- ----------------------------------------------------------------------------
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
    'firecrawl_api_key_6'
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

-- ----------------------------------------------------------------------------
-- Retorna apenas SE cada chave permitida está armazenada (nunca o valor).
-- ----------------------------------------------------------------------------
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
      ('firecrawl_api_key_6')
  )
  select
    a.name as key_name,
    exists (select 1 from vault.secrets s where s.name = a.name) as configured
  from allowed a
  order by a.name;
$$;

-- ----------------------------------------------------------------------------
-- Remove uma chave permitida.
-- ----------------------------------------------------------------------------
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
    'firecrawl_api_key_6'
  ) then
    raise exception 'invalid_secret_name' using errcode = '22023';
  end if;

  delete from vault.secrets s where s.name = p_name;
end;
$$;

-- ----------------------------------------------------------------------------
-- Privilégios: somente service_role (Edge Functions) pode executar.
-- ----------------------------------------------------------------------------
revoke all on function public.integration_secret_set(text, text) from public, anon, authenticated;
revoke all on function public.integration_secret_get(text) from public, anon, authenticated;
revoke all on function public.integration_secret_status() from public, anon, authenticated;
revoke all on function public.integration_secret_delete(text) from public, anon, authenticated;

grant execute on function public.integration_secret_set(text, text) to service_role;
grant execute on function public.integration_secret_get(text) to service_role;
grant execute on function public.integration_secret_status() to service_role;
grant execute on function public.integration_secret_delete(text) to service_role;
