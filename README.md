# YouTube Intelligence

Plataforma web privada de inteligência de mercado e produção estratégica de conteúdo para YouTube.
Não é um gerador de vídeos: é uma central de inteligência que pesquisa, analisa e entrega projetos de
conteúdo completos, prontos para produção.

**Fase atual:** Fase 1 — Fundação (estrutura simplificada).

> **Autenticação:** acesso privado com e-mail e senha via Supabase Auth. Todas as páginas internas
> exigem uma sessão válida e as políticas RLS permanecem ativas. Não há cadastro público: a conta
> inicial é criada manualmente pelo administrador no painel do Supabase (Authentication → Users).

## Menu simplificado

| Menu | Abas / conteúdo |
| --- | --- |
| **Dashboard** | Visão geral, indicadores reais, atividade e checklist de configuração |
| **Pesquisar** | Radar de Mercado (nichos/subnichos, palavras-chave, vídeos fora da curva, oportunidades e mapa de mercado automático do canal) · Concorrentes (canais concorrentes + auditorias) |
| **Criar** | Laboratório de Ideias (temas e avaliação) · Estúdio de Roteiros (projetos, títulos, estrutura narrativa, roteiros) |
| **Produzir** | Publicação & Thumbnail (prompts de thumbnail, descrição, palavras-chave, tags, hashtags) · Storyboard & Prompts (prompts de imagem por trecho da narração) · Planejamento |
| **Integrações** | DeepSeek (API Key, teste, status, modelo) · Firecrawl (6 contas independentes, teste por conta, status) · outras integrações preparadas |
| **Meus Canais** *(secundário)* | Canais próprios e concorrentes · Monitoramento |
| **Configurações** *(secundário)* | Conta, preferências do workspace e segurança |

As rotas antigas (`/radar`, `/auditoria`, `/ideias`, `/roteiros`, `/storyboard`, `/planejamento`,
`/monitoramento`, `/apis`) continuam funcionando por redirecionamento para as novas áreas e abas.

## Stack

- **Frontend:** React 19, Vite 8, TypeScript 7, Tailwind CSS 4, React Router, Recharts, Lucide Icons
- **Backend / BaaS:** Supabase (Authentication, Postgres com RLS, Supabase Vault, Edge Functions em Deno)
- **Inteligência:** DeepSeek API (via Edge Function server-side)
- **Integrações:** DeepSeek API, Firecrawl (6 contas com rotação automática), YouTube Data API v3 e
  YouTube Analytics API (OAuth 2.0 com refresh token no Vault)
- **Hospedagem prevista:** Vercel (frontend) + Supabase

## Estrutura de pastas

```
.
├── public/                         # favicon e ativos públicos
├── src/
│   ├── components/
│   │   ├── brand/                  # marca e logotipo
│   │   ├── channels/               # modal de cadastro/edição de canal
│   │   ├── ideas/                  # modal de ideia
│   │   ├── layout/                 # AppShell, Sidebar, Header, ProtectedRoute
│   │   ├── projects/               # modal de projeto de vídeo
│   │   ├── sections/               # conteúdo das abas (pesquisa, concorrentes, ideias,
│   │   │                           # roteiros, publicação, storyboard, planejamento,
│   │   │                           # canais, monitoramento)
│   │   └── ui/                     # Button, Card, Badge, Field, Modal, Tabs, Toast, etc.
│   ├── config/                     # navegação (4 áreas + secundários)
│   ├── hooks/                      # AuthProvider, useAuth, useQuery, useTabParam
│   ├── lib/                        # env, utils, labels de domínio
│   ├── pages/                      # Dashboard, Pesquisar, Criar, Produzir, Integrações,
│   │                               # Meus Canais, Configurações, Login, 404
│   ├── services/
│   │   ├── integrations/           # clientes das Edge Functions (agentes, chaves, status, Firecrawl, YouTube)
│   │   └── supabase/               # cliente, auth, perfil e repositórios por entidade
│   └── types/                      # tipos do banco e de domínio
├── supabase/
│   ├── migrations/
│   │   ├── 20261217000001_initial_schema.sql
│   │   ├── 20261217000002_integration_secrets.sql
│   │   └── 20261217000003_youtube_secrets.sql
│   └── functions/
│       ├── _shared/                # CORS, auth, secrets/Vault, DeepSeek, Firecrawl, YouTube, OAuth, agentes
│       ├── ai-agent/               # proxy autenticado da DeepSeek com registro de agentes
│       ├── integration-status/     # status das integrações (nunca retorna valores de chaves)
│       ├── integration-keys/       # salvar/remover/testar chaves (Vault + testes de conexão)
│       ├── firecrawl-proxy/        # scrape/search com rotação das 6 contas
│       ├── youtube-proxy/          # canais e busca de vídeos (dados públicos)
│       ├── youtube-oauth/          # start/test/disconnect do OAuth 2.0 (JWT obrigatório)
│       └── youtube-oauth-callback/ # callback público do Google (protegido por state HMAC assinado)
├── .env.example
└── package.json
```

## Rodando localmente

```bash
npm install
npm run dev
```

Sem `.env.local` configurado, o modo de desenvolvimento abre em **visualização local** (sem login,
sem persistência, apenas estados vazios). Em produção, sem configuração, a aplicação bloqueia o acesso
e exibe as instruções de setup.

### 1. Configurar o frontend

```bash
cp .env.example .env.local
```

Preencha:

```env
VITE_SUPABASE_URL=https://SEU_PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_ANON_KEY
```

A chave `anon` é pública por design; a proteção real vem das políticas de RLS e do Supabase Auth.
Nenhuma chave de terceiros (DeepSeek, Firecrawl, YouTube) é usada no frontend.

### 2. Preparar o Supabase

1. Crie um projeto gratuito em https://supabase.com.
2. Aplique as migrações em ordem:
   - via CLI: `supabase link --project-ref SEU_REF` e `supabase db push`, ou
   - via painel: SQL Editor → executar `20261217000001_initial_schema.sql`,
     `20261217000002_integration_secrets.sql` e `20261217000003_youtube_secrets.sql`, nesta ordem.
3. Em **Authentication → Providers → Email**, mantenha e-mail/senha habilitado.
4. Crie seu usuário manualmente no painel: **Authentication → Users → Add user** (não há cadastro
   público na aplicação). Em **Authentication → Sign In / Providers**, desative "Allow new users to
   sign up" para manter a plataforma privada.
5. Em **Authentication → URL Configuration**, adicione a URL local (e a futura URL da Vercel) em
   Redirect URLs.

A primeira migração cria as tabelas, índices, triggers, políticas de RLS e o registro automático do
perfil. A segunda habilita o armazenamento criptografado de chaves no **Supabase Vault**, com funções
restritas ao `service_role` (usadas somente pelas Edge Functions).

### 3. Edge Functions e secrets

```bash
supabase functions deploy \
  ai-agent integration-status integration-keys firecrawl-proxy youtube-proxy \
  market-radar youtube-oauth
supabase functions deploy youtube-oauth-callback --no-verify-jwt
```

As chaves da DeepSeek e das 6 contas Firecrawl podem ser inseridas diretamente na tela
**Integrações** (armazenadas no Vault). Opcionalmente, podem ser definidas como secrets de ambiente
(fallback — as chaves salvas pelo painel têm prioridade):

```bash
supabase secrets set \
  DEEPSEEK_API_KEY=sua_chave \
  DEEPSEEK_MODEL=deepseek-chat \
  FIRECRAWL_API_KEY_1=chave_1 \
  FIRECRAWL_API_KEY_2=chave_2 \
  FIRECRAWL_API_KEY_3=chave_3 \
  FIRECRAWL_API_KEY_4=chave_4 \
  FIRECRAWL_API_KEY_5=chave_5 \
  FIRECRAWL_API_KEY_6=chave_6 \
  YOUTUBE_API_KEY=sua_chave
```

Opcionais:

- `APP_ORIGIN` — origem permitida em CORS (ex.: `https://seu-app.vercel.app`; padrão `*`).
- `DEEPSEEK_BASE_URL` — padrão `https://api.deepseek.com`.
- `FIRECRAWL_BASE_URL` — padrão `https://api.firecrawl.dev` (endpoints v2: `/v2/scrape`, `/v2/search` e `/v2/team/credit-usage`).
- `YOUTUBE_OAUTH_CLIENT_ID`, `YOUTUBE_OAUTH_CLIENT_SECRET`, `YOUTUBE_OAUTH_REFRESH_TOKEN` — fase futura.

As funções validam o JWT do usuário (`auth.getUser()`) e continuam protegidas mesmo se implantadas
com `--no-verify-jwt`.

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Typecheck + build de produção |
| `npm run preview` | Pré-visualização do build |
| `npm run lint` | Lint com oxlint |

## Integrações: chaves, testes e rotação

- **Armazenamento seguro:** chaves inseridas pela interface são gravadas no Supabase Vault
  (criptografadas em repouso) por funções SQL `security definer` restritas ao `service_role`
  (`integration_secret_set/get/status/delete`) com whitelist fixa de nomes. Nenhum valor é gravado em
  tabelas expostas pela Data API nem retornado ao navegador. A interface exibe apenas status, origem
  (`Salva no painel` / `Via ambiente`) e resultado dos testes.
- **DeepSeek:** a tela Integrações permite inserir a API Key, salvar, remover e testar a conexão
  (`GET /models`, sem consumir tokens). A chave é resolvida primeiro no Vault e depois em
  `DEEPSEEK_API_KEY`. O `ai-agent` continua usando essa chave no servidor.
- **Firecrawl (6 contas):** a tela exibe seis campos independentes (`FIRECRAWL_API_KEY_1 … 6` ou Vault:
  `firecrawl_api_key_1 … 6`), cada um com status, salvar/remover e teste individual via
  `GET /v2/team/credit-usage` (não consome créditos; lê `data.remainingCredits` ou `remaining_credits`
  e exibe os créditos restantes). Resposta 404 "Could not find credit usage information" é tratada
  como conexão válida sem dados de crédito para a conta.
- **Rotação automática:** `_shared/firecrawl.ts` tenta a próxima conta disponível quando ocorre
  créditos esgotados (402/403/400 de saldo), limite de requisições (429, respeitando `Retry-After`),
  chave inválida (401/403) ou indisponibilidade temporária (408/5xx/rede). Cada falha coloca a conta em
  cooldown (chave inválida e créditos esgotados: 30 min; rate limit: 5 min ou `Retry-After`; temporária:
  90 s) — chaves inválidas não são repetidas em loop. Erros de configuração, requisição inválida ou
  endpoint descontinuado (ex.: rota depreciada, 404/405/410/422) **não** rotacionam as demais chaves
  nem aplicam cooldown: a execução é interrompida com erro explícito. As tentativas e falhas ficam
  registradas em `operation_logs`, sem nunca incluir o valor das chaves.
- **YouTube Data API v3:** chave cadastrada pela tela Integrações é armazenada no Vault
  (`youtube_api_key`) ou resolvida de `YOUTUBE_API_KEY`; o `youtube-proxy` usa a mesma resolução
  (Vault tem prioridade). O teste de conexão faz uma chamada real a
  `GET https://www.googleapis.com/youtube/v3/videoCategories?part=snippet&regionCode=US` (1 unidade de
  cota) e classifica chave inválida, cota/limite, API não habilitada/restrições e indisponibilidade.
  Mensagens de erro redigem qualquer ocorrência da chave.
- **YouTube Analytics API (OAuth 2.0):**
  - **URL de callback (cadastrar no Google Cloud, cliente OAuth do tipo Web application):**
    `https://tcrruqmeugtffyuokaor.supabase.co/functions/v1/youtube-oauth-callback`
    (o padrão é `${SUPABASE_URL}/functions/v1/youtube-oauth-callback`; pode ser sobrescrito por
    `YOUTUBE_OAUTH_REDIRECT_URI`).
  - **Escopos:** `https://www.googleapis.com/auth/yt-analytics.readonly` (métricas) e
    `https://www.googleapis.com/auth/youtube.readonly` (identificação do canal via `channels.list` e
    requisito atual do `reports.query`). São enviados `access_type=offline` e `prompt=consent`.
  - **Fluxo:** o botão “Conectar meu canal do YouTube” chama `youtube-oauth` (JWT) com a ação `start`,
    que gera um `state` assinado (HMAC-SHA256 com chave interna do servidor, validade de 10 min,
    vinculado ao usuário e à origem de retorno) e redireciona ao Google. O callback público
    `youtube-oauth-callback` valida o `state`, troca o `code` por tokens no servidor, salva o refresh
    token no Vault (`youtube_oauth_refresh_token`), identifica o canal autorizado e executa uma
    consulta de verificação à YouTube Analytics API. O navegador recebe apenas um redirect de volta
    para `/integracoes` com um código de status (nunca tokens).
  - **Renovação automática:** o access token é mantido em cache por isolate e renovado via refresh
    token quando expira; em `401` da API há renovação forçada e uma nova tentativa. O refresh token
    nunca sai do Vault/servidor.
  - **Importação automática do canal próprio:** ao concluir o OAuth, o callback identifica o canal
    real (`channels.list?mine=true`), cria ou atualiza o registro em `channels` com
    `is_owned = true` (nome, ID, handle, URL, descrição e thumbnail), garante as configurações
    padrão em `channel_settings` sem exigir campos estratégicos e redireciona para `/canais` com
    uma confirmação. Canais já cadastrados são reconhecidos por `youtube_channel_id`/handle e
    atualizados sem duplicar, preservando nicho e configurações existentes. O cadastro manual em
    Meus Canais continua disponível para concorrentes e canais de referência.
  - **Metadados:** canal autorizado, data de conexão e última verificação ficam em
    `integration_configs.settings` (não secreto) do provedor `youtube_analytics`.
  - **Ações:** “Testar consulta” chama `youtube-oauth` (`test`) e “Desconectar” (`disconnect`) revoga
    o token no Google, remove o refresh token do Vault e limpa os metadados.
  - **Produção:** defina o secret `APP_ORIGIN` com a URL do frontend (ex.: URL da Vercel) para a
    allowlist de retorno/CORS; em desenvolvimento são permitidas `http://127.0.0.1:5173` e
    `http://localhost:5173`.
  - O `youtube-oauth-callback` é a única função pública (`verify_jwt=false`), pois recebe o redirect
    do navegador; a proteção é o `state` assinado. Todas as demais funções mantêm `verify_jwt=true`.
- **Status:** `integration-status` informa apenas se cada chave existe, a origem (Vault/ambiente), o
  estado das credenciais OAuth e a conexão do canal (sem valores secretos).

## Banco de dados

Tabelas iniciais (todas com RLS isolando por `auth.uid()`):

- `profiles` — perfil e preferências do workspace
- `channels` — canais próprios e concorrentes
- `channel_settings` — configuração estratégica por canal
- `research_runs` — pesquisas do Radar de Mercado
- `audits` — auditorias de canais
- `video_projects` — projetos de vídeo
- `content_ideas` — ideias de conteúdo
- `scripts` — roteiros versionados por projeto (inclui `seo` com materiais de publicação)
- `scenes` — cenas e prompts de imagem (storyboard)
- `channel_monitors` — monitores de canais
- `channel_snapshots` — histórico de métricas coletadas
- `integration_configs` — preferências não secretas de integrações
- `operation_logs` — histórico de operações do workspace

Tabelas filhas também verificam a posse do registro pai nas políticas de RLS. Usuários anônimos não
têm nenhuma política (acesso negado). `operation_logs` permite apenas leitura e inserção pelo cliente.
As chaves de API **não** ficam nessas tabelas: ficam no `vault.secrets`.

## Edge Functions

- **`ai-agent`** — executa agentes especializados usando DeepSeek. Recebe
  `{ agent, input, context?, model?, responseFormat? }`, valida o usuário autenticado, monta o prompt
  de sistema do agente, chama `https://api.deepseek.com/chat/completions`, registra tokens/duração em
  `operation_logs` e devolve `{ agent, agentName, model, content, usage }`. Modelos permitidos:
  `deepseek-chat` e `deepseek-reasoner`.
  Agentes registrados em `_shared/agents.ts`: `market-researcher`, `channel-auditor`,
  `opportunity-strategist`, `idea-generator`, `video-strategist`, `script-writer`,
  `title-seo-specialist`, `thumbnail-prompt-artist`, `storyboard-director`, `editorial-planner`.
- **`integration-status`** — status das integrações e origem das chaves (booleanos, contagem e
  cooldown não são expostos como segredos).
- **`integration-keys`** — ações `save`, `delete` e `test` para a chave DeepSeek e para cada uma das
  6 contas Firecrawl; grava/remove no Vault via `service_role`, testa a conexão, aplica o resultado ao
  controle de rotação e registra operações sem o valor da chave.
- **`firecrawl-proxy`** — ações `scrape` (`/v2/scrape`) e `search` (`/v2/search`) com rotação
  automática entre as 6 contas e registro de tentativas/falhas.
- **`youtube-proxy`** — ações `channel` (por ID ou handle) e `search_videos` (com estatísticas reais
  de `videos.list`).
- **`market-radar`** — Radar de Mercado (Fase 2): exige JWT, registra a pesquisa em
  `research_runs`, coleta vídeos/canais reais na YouTube Data API v3, busca fontes complementares no
  Firecrawl (`/v2/search`), interpreta somente os dados reais com DeepSeek (JSON validado, evidências
  inventadas descartadas) e salva resultados, análise, tokens e status. Classifica vídeos fora da
  curva com critérios explícitos (`views ≥ 5.000` e `views/inscritos ≥ 3×` ou `≥ 2×` a mediana dos
  outros vídeos do mesmo canal na amostra). Falhas no Firecrawl viram avisos não fatais; falhas na
  YouTube Data API ou no DeepSeek marcam a pesquisa como `failed`.
- **`market-map`** — mapa de mercado automático do canal: exige JWT e `{ channel_id }`, analisa
  descrição/nicho/configurações e vídeos públicos reais do canal, classifica o segmento editorial
  com DeepSeek, busca canais e vídeos candidatos na YouTube Data API v3, seleciona os mais
  relevantes por desempenho relativo real (`views/inscritos`, desempenho vs mediana do próprio canal,
  outliers) e gera temas, formatos, canais pequenos com resultado, assuntos pouco explorados e
  oportunidades com evidências reais (`dados_comprovados` ou `hipotese`). Salva em `research_runs`
  (`kind='channel_map'`) e serve de contexto no Laboratório de Ideias.

## O que já funciona

- Interface completa e responsiva com a identidade visual aprovada, agora com navegação em 4 áreas
  principais (Pesquisar, Criar, Produzir, Integrações) + Dashboard + área secundária discreta
  (Meus Canais e Configurações)
- Abas internas com deep-link (`?aba=...`) e redirecionamento das rotas antigas
- Autenticação por e-mail/senha via Supabase Auth (login, restauração e renovação automática de
  sessão, logout, redefinição de senha e alteração de senha autenticado; sem cadastro público)
- CRUD real (persistido no Supabase) de: canais + configurações por canal, ideias de conteúdo,
  projetos de vídeo e monitores de canais
- Dashboard com indicadores e gráfico de atividade calculados a partir dos dados reais do banco
- Planejamento Editorial alimentado pelas datas reais dos projetos
- Configurações de perfil e preferências do workspace, com RLS
- Tela de Integrações com configuração segura e testes de conexão para DeepSeek, as 6 contas
  Firecrawl e YouTube Data API v3; YouTube Analytics via OAuth 2.0 com refresh token no Vault e
  importação automática do canal próprio
- **Radar de Mercado funcional (Fase 2):** pesquisas reais de nichos, palavras-chave, vídeos fora
  da curva e oportunidades com YouTube Data API v3 + Firecrawl v2 + DeepSeek, histórico persistido em
  `research_runs`, filtros por categoria, abertura de pesquisas anteriores, fontes/links, critérios
  transparentes de outlier e estados de execução/falha/sem resultados
- **Mapa de mercado automático do canal:** identifica segmento editorial, formatos, público,
  concorrentes reais e vídeos de destaque a partir dos dados públicos do canal, com top 10 canais e
  top 15 vídeos expansíveis (12 canais e 20 vídeos), temas, formatos com potencial, canais pequenos
  com resultado, assuntos pouco explorados, oportunidades com evidências reais (badges Comprovado /
  Hipótese), riscos e próximos dados a coletar; integrado ao histórico e ao Laboratório de Ideias
- Migrações SQL completas (esquema + RLS + Vault) e Edge Functions prontas para deploy
- Arquitetura de agentes especializados preservada para os próximos módulos
- Modo de visualização local em desenvolvimento quando o Supabase ainda não foi configurado

## Pendências (próximas fases)

- **Fase 2 (demais módulos):** auditorias de canais e geração de
  ideias/estratégia/roteiro/títulos/SEO/thumbnail/storyboard pelos agentes via DeepSeek, usando
  YouTube Data API e Firecrawl (o Radar de Mercado já está funcional)
- **Fase 3:** monitoramento automático com coleta agendada de snapshots e gráficos históricos usando
  as credenciais OAuth da YouTube Analytics já conectadas
- **Publicação:** deploy do frontend na Vercel, configuração de domínio, variáveis de ambiente de
  produção e URL de redirect no Supabase (não executado nesta fase)
- Configuração real do projeto Supabase (migrações, secrets e deploy das Edge Functions) — depende
  das suas credenciais; as Edge Functions não foram executadas localmente (Deno não instalado)
- Testes automatizados e observabilidade avançada

## Segurança

- Segredos apenas no Supabase Vault (criptografado) ou em Supabase Secrets (ambiente das Edge Functions)
- Funções SQL do Vault restritas ao `service_role`, com whitelist fixa de nomes de chaves
- Edge Functions exigem usuário autenticado e nunca retornam valores de chaves
- Frontend usa somente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
- RLS habilitado em todas as tabelas, com verificação de posse também nas tabelas filhas
- `.env` e `.env.local` ignorados pelo Git
