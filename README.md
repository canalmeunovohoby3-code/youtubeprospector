# YouTube Intelligence

Plataforma web privada de inteligência de mercado e produção estratégica de conteúdo para YouTube.
Não é um gerador de vídeos: é uma central de inteligência que pesquisa, analisa e entrega projetos de
conteúdo completos, prontos para produção.

**Fase atual:** Fase 1 — Fundação (estrutura simplificada).

## Menu simplificado

| Menu | Abas / conteúdo |
| --- | --- |
| **Dashboard** | Visão geral, indicadores reais, atividade e checklist de configuração |
| **Pesquisar** | Radar de Mercado (nichos/subnichos, palavras-chave, vídeos fora da curva, oportunidades) · Concorrentes (canais concorrentes + auditorias) |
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
- **Integrações preparadas:** Firecrawl (6 contas com rotação automática), YouTube Data API v3,
  YouTube Analytics API (OAuth, fase futura)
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
│   │   └── 20261217000002_integration_secrets.sql
│   └── functions/
│       ├── _shared/                # CORS, auth, secrets/Vault, DeepSeek, Firecrawl (6 contas), YouTube, agentes
│       ├── ai-agent/               # proxy autenticado da DeepSeek com registro de agentes
│       ├── integration-status/     # status das integrações (nunca retorna valores de chaves)
│       ├── integration-keys/       # salvar/remover/testar chaves (Vault + testes de conexão)
│       ├── firecrawl-proxy/        # scrape/search com rotação das 6 contas
│       └── youtube-proxy/          # canais e busca de vídeos (dados públicos)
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
VITE_ALLOW_SIGNUP=true   # apenas durante a criação do primeiro usuário
```

A chave `anon` é pública por design; a proteção real vem das políticas de RLS e do Supabase Auth.
Nenhuma chave de terceiros (DeepSeek, Firecrawl, YouTube) é usada no frontend.

### 2. Preparar o Supabase

1. Crie um projeto gratuito em https://supabase.com.
2. Aplique as migrações em ordem:
   - via CLI: `supabase link --project-ref SEU_REF` e `supabase db push`, ou
   - via painel: SQL Editor → executar `20261217000001_initial_schema.sql` e depois
     `20261217000002_integration_secrets.sql`.
3. Em **Authentication → Providers → Email**, mantenha e-mail/senha habilitado.
4. Crie seu usuário: rode a aplicação com `VITE_ALLOW_SIGNUP=true`, use "Criar conta" na tela de
   login (ou crie manualmente em Authentication → Users). Depois:
   - volte `VITE_ALLOW_SIGNUP=false` no `.env.local`;
   - desative novos cadastros em Authentication → Sign In / Providers (Allow new users to sign up).
5. Em **Authentication → URL Configuration**, adicione a URL local (e a futura URL da Vercel) em
   Redirect URLs.

A primeira migração cria as tabelas, índices, triggers, políticas de RLS e o registro automático do
perfil. A segunda habilita o armazenamento criptografado de chaves no **Supabase Vault**, com funções
restritas ao `service_role` (usadas somente pelas Edge Functions).

### 3. Edge Functions e secrets

```bash
supabase functions deploy \
  ai-agent integration-status integration-keys firecrawl-proxy youtube-proxy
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
- `FIRECRAWL_BASE_URL` — padrão `https://api.firecrawl.dev` (endpoints `/v1/scrape`, `/v1/search` e `/v1/team/credit-usage`).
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
  `GET /v1/team/credit-usage` (não consome créditos; exibe créditos restantes quando disponíveis).
- **Rotação automática:** `_shared/firecrawl.ts` tenta a próxima conta disponível quando ocorre
  créditos esgotados (402/403/400 de saldo), limite de requisições (429, respeitando `Retry-After`),
  chave inválida (401/403) ou indisponibilidade temporária (408/5xx/rede). Cada falha coloca a conta em
  cooldown (chave inválida e créditos esgotados: 30 min; rate limit: 5 min ou `Retry-After`; temporária:
  90 s) — chaves inválidas não são repetidas em loop. As tentativas e falhas ficam registradas em
  `operation_logs`, sem nunca incluir o valor das chaves.
- **Status:** `integration-status` informa apenas se cada chave existe e sua origem; nunca retorna
  valores. `youtube_data` e `youtube_analytics` permanecem preparados apenas via secrets.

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
- **`firecrawl-proxy`** — ações `scrape` e `search` com rotação automática entre as 6 contas e
  registro de tentativas/falhas.
- **`youtube-proxy`** — ações `channel` (por ID ou handle) e `search_videos` (com estatísticas reais
  de `videos.list`).

## O que já funciona

- Interface completa e responsiva com a identidade visual aprovada, agora com navegação em 4 áreas
  principais (Pesquisar, Criar, Produzir, Integrações) + Dashboard + área secundária discreta
  (Meus Canais e Configurações)
- Abas internas com deep-link (`?aba=...`) e redirecionamento das rotas antigas
- Autenticação por e-mail/senha via Supabase Auth (login, cadastro controlado por flag, logout,
  redefinição de senha, alteração de senha autenticado)
- CRUD real (persistido no Supabase) de: canais + configurações por canal, ideias de conteúdo,
  projetos de vídeo e monitores de canais
- Dashboard com indicadores e gráfico de atividade calculados a partir dos dados reais do banco
- Planejamento Editorial alimentado pelas datas reais dos projetos
- Configurações de perfil e preferências do workspace, com RLS
- Tela de Integrações com configuração segura e testes de conexão para DeepSeek e para as 6 contas
  Firecrawl; status de YouTube Data/Analytics preservado
- Migrações SQL completas (esquema + RLS + Vault) e Edge Functions prontas para deploy
- Arquitetura de agentes especializados preservada para a Fase 2
- Modo de visualização local em desenvolvimento quando o Supabase ainda não foi configurado

## Pendências (próximas fases)

- **Fase 2:** execução real das pesquisas no Radar, auditorias de canais e geração de
  ideias/estratégia/roteiro/títulos/SEO/thumbnail/storyboard pelos agentes via DeepSeek, usando
  YouTube Data API e Firecrawl; telas de execução e visualização de resultados
- **Fase 3:** monitoramento automático com coleta agendada de snapshots, gráficos históricos e
  fluxo OAuth da YouTube Analytics API para canais próprios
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
