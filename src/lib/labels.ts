import type {
  Audit,
  ChannelMonitor,
  ContentIdea,
  IntegrationProvider,
  VideoProject,
} from '@/types/domain'

type Meta = {
  label: string
  tone: 'brand' | 'success' | 'warning' | 'danger' | 'neutral'
}

export const ideaStatusMeta: Record<ContentIdea['status'], Meta> = {
  backlog: { label: 'Backlog', tone: 'neutral' },
  evaluating: { label: 'Em avaliação', tone: 'warning' },
  approved: { label: 'Aprovada', tone: 'success' },
  rejected: { label: 'Descartada', tone: 'danger' },
  converted: { label: 'Convertida em projeto', tone: 'brand' },
}

export const ideaSourceLabel: Record<ContentIdea['source'], string> = {
  manual: 'Manual',
  ai_research: 'Pesquisa IA',
  ai_opportunity: 'Oportunidade IA',
}

export const projectStatusMeta: Record<VideoProject['status'], Meta> = {
  draft: { label: 'Rascunho', tone: 'neutral' },
  research: { label: 'Em pesquisa', tone: 'warning' },
  strategy: { label: 'Estratégia', tone: 'warning' },
  script: { label: 'Roteiro', tone: 'brand' },
  storyboard: { label: 'Storyboard', tone: 'brand' },
  ready: { label: 'Pronto para produção', tone: 'success' },
  scheduled: { label: 'Agendado', tone: 'success' },
  published: { label: 'Publicado', tone: 'brand' },
  archived: { label: 'Arquivado', tone: 'neutral' },
}

export const projectFormatMeta: Record<VideoProject['format'], Meta> = {
  long_form: { label: 'Vídeo longo', tone: 'neutral' },
  short: { label: 'Short', tone: 'neutral' },
  series: { label: 'Série', tone: 'neutral' },
  live: { label: 'Live', tone: 'neutral' },
  podcast: { label: 'Podcast', tone: 'neutral' },
}

export const monitorFrequencyMeta: Record<ChannelMonitor['frequency'], Meta> = {
  daily: { label: 'Diário', tone: 'brand' },
  weekly: { label: 'Semanal', tone: 'neutral' },
  monthly: { label: 'Mensal', tone: 'neutral' },
  manual: { label: 'Manual', tone: 'neutral' },
}

export const researchKindMeta: Record<string, Meta> = {
  niche_scan: { label: 'Varredura de nicho', tone: 'brand' },
  keyword_scan: { label: 'Varredura de palavras-chave', tone: 'brand' },
  outlier_scan: { label: 'Vídeos fora da curva', tone: 'warning' },
  opportunity_scan: { label: 'Oportunidades', tone: 'success' },
  competitor_scan: { label: 'Concorrência', tone: 'neutral' },
  channel_map: { label: 'Mapa de mercado', tone: 'brand' },
}

export const auditStatusMeta: Record<Audit['status'], Meta> = {
  pending: { label: 'Pendente', tone: 'neutral' },
  running: { label: 'Em execução', tone: 'warning' },
  completed: { label: 'Concluída', tone: 'success' },
  failed: { label: 'Falhou', tone: 'danger' },
}

export const researchStatusMeta: Record<string, Meta> = {
  pending: { label: 'Pendente', tone: 'neutral' },
  running: { label: 'Em execução', tone: 'warning' },
  completed: { label: 'Concluída', tone: 'success' },
  failed: { label: 'Falhou', tone: 'danger' },
}

export const providerMeta: Record<
  IntegrationProvider,
  { name: string; role: string; envVars: string[] }
> = {
  deepseek: {
    name: 'DeepSeek API',
    role: 'Inteligência principal: pesquisa interpretativa, estratégia, análise e geração de conteúdo.',
    envVars: ['DEEPSEEK_API_KEY (opcional, via ambiente)'],
  },
  firecrawl: {
    name: 'Firecrawl',
    role: 'Coleta e leitura de páginas da web. Seis contas com rotação automática.',
    envVars: ['FIRECRAWL_API_KEY_1 … FIRECRAWL_API_KEY_6 (opcional, via ambiente)'],
  },
  youtube_data: {
    name: 'YouTube Data API v3',
    role: 'Dados públicos de canais, vídeos, estatísticas e pesquisas.',
    envVars: ['YOUTUBE_API_KEY'],
  },
  youtube_analytics: {
    name: 'YouTube Analytics API',
    role: 'Dados privados dos seus próprios canais via OAuth 2.0 (visualizações, minutos assistidos e canal autorizado).',
    envVars: [
      'YOUTUBE_OAUTH_CLIENT_ID',
      'YOUTUBE_OAUTH_CLIENT_SECRET',
      'YOUTUBE_OAUTH_REFRESH_TOKEN',
    ],
  },
}

export const deepseekModels = [
  { value: 'deepseek-chat', label: 'deepseek-chat' },
  { value: 'deepseek-reasoner', label: 'deepseek-reasoner' },
] as const
