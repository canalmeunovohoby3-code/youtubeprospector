import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Flame, Radar, RefreshCw, Search } from 'lucide-react'
import { MarketMapView } from '@/components/radar/MarketMapView'
import { RadarResultView } from '@/components/radar/RadarResultView'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ClearModuleButton } from '@/components/ui/ClearModuleButton'
import { EmptyState } from '@/components/ui/EmptyState'
import { Field, Input, Select } from '@/components/ui/Field'
import { LoadingState, Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { researchKindMeta, researchStatusMeta } from '@/lib/labels'
import { cn, formatDateTime, getErrorMessage } from '@/lib/utils'
import { mapChannelMarket, runMarketRadar } from '@/services/integrations/marketRadar'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import { clearResearchRuns, listResearchRuns } from '@/services/supabase/research'
import type { ResearchRun } from '@/types/domain'
import type { RadarKind } from '@/types/radar'

type KindFilter =
  | 'all'
  | 'niche_scan'
  | 'keyword_scan'
  | 'outlier_scan'
  | 'opportunity_scan'
  | 'competitor_scan'
  | 'channel_map'

const kindFilters: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'channel_map', label: 'Mapa de mercado' },
  { value: 'niche_scan', label: 'Nichos e subnichos' },
  { value: 'keyword_scan', label: 'Palavras-chave' },
  { value: 'outlier_scan', label: 'Vídeos fora da curva' },
  { value: 'opportunity_scan', label: 'Oportunidades' },
  { value: 'competitor_scan', label: 'Concorrentes' },
]

type ResearchData = {
  runs: ResearchRun[]
  channels: ChannelLite[]
}

const researchKindOptions: { value: RadarKind; label: string }[] = [
  { value: 'niche_scan', label: 'Nichos e subnichos' },
  { value: 'keyword_scan', label: 'Palavras-chave' },
  { value: 'outlier_scan', label: 'Vídeos fora da curva' },
  { value: 'opportunity_scan', label: 'Oportunidades' },
]

const EMPTY_RUNS: ResearchRun[] = []

export function ResearchSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<ResearchData>(
    async () => {
      if (previewMode) return { runs: [], channels: [] }
      const [runs, channels] = await Promise.all([
        listResearchRuns(),
        listChannelsLite(),
      ])
      return { runs, channels }
    },
    [previewMode],
  )
  const [filter, setFilter] = useState<KindFilter>('all')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<RadarKind>('outlier_scan')
  const [radarVideoFormat, setRadarVideoFormat] = useState<'long' | 'short' | 'any'>('long')
  const [radarPeriod, setRadarPeriod] = useState('any')
  const [radarChannelSize, setRadarChannelSize] = useState('all')
  const [radarMinViews, setRadarMinViews] = useState('5000')
  const [radarMaxViews, setRadarMaxViews] = useState('')
  const [radarMinVsr, setRadarMinVsr] = useState('')
  const [radarMinMultiplier, setRadarMinMultiplier] = useState('')
  const [radarMinSubscribers, setRadarMinSubscribers] = useState('')
  const [radarMaxSubscribers, setRadarMaxSubscribers] = useState('')
  const [radarRequireConfidentBaseline, setRadarRequireConfidentBaseline] = useState(false)
  const [running, setRunning] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mapChannelId, setMapChannelId] = useState<string | null>(null)
  const [mapReference, setMapReference] = useState('')
  const [mapping, setMapping] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const [radarChannelId, setRadarChannelId] = useState<string | null>(null)

  const runs = data?.runs ?? EMPTY_RUNS
  const channels = data?.channels ?? []

  const defaultChannelId = (channels.find((channel) => channel.is_owned) ?? channels[0])?.id ?? ''
  const selectedMapChannelId = mapChannelId === null ? defaultChannelId : mapChannelId
  const selectedRadarChannelId = radarChannelId === null ? defaultChannelId : radarChannelId

  const counts: Record<KindFilter, number> = {
    all: runs.length,
    niche_scan: 0,
    keyword_scan: 0,
    outlier_scan: 0,
    opportunity_scan: 0,
    competitor_scan: 0,
    channel_map: 0,
  }
  for (const run of runs) {
    if (run.kind in counts) counts[run.kind as KindFilter] += 1
  }
  const filtered = filter === 'all' ? runs : runs.filter((run) => run.kind === filter)
  const selectedRun = runs.find((run) => run.id === selectedId) ?? runs[0] ?? null

  const handleMapChannel = async () => {
    const reference = mapReference.trim()
    if (!selectedMapChannelId && !reference) {
      setMapError('Selecione um canal cadastrado ou informe um link/@handle/ID do YouTube.')
      return
    }
    setMapping(true)
    setMapError(null)
    try {
      const { run } = reference
        ? await mapChannelMarket({ youtube_channel: reference })
        : await mapChannelMarket(selectedMapChannelId)
      setSelectedId(run.id)
      setFilter('all')
      setMapReference('')
      toast({
        tone: 'success',
        title: 'Mapa de mercado gerado',
        description: run.summary
          ? run.summary.slice(0, 160)
          : 'Perfil, concorrentes diretos, referências de formato e oportunidades identificados.',
      })
      reload()
    } catch (mapFailure) {
      const message = getErrorMessage(mapFailure)
      setMapError(message)
      toast({ tone: 'error', title: 'Não foi possível gerar o mapa de mercado', description: message })
      reload()
    } finally {
      setMapping(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    const cleanQuery = query.trim()
    if (cleanQuery.length < 2 && !selectedRadarChannelId) {
      setSubmitError(
        'Selecione um canal para usar o perfil editorial ou informe um tema/consulta com pelo menos 2 caracteres.',
      )
      return
    }
    const minViewsValue = radarMinViews.trim() === '' ? null : Number(radarMinViews)
    const maxViewsValue = radarMaxViews.trim() === '' ? null : Number(radarMaxViews)
    if (minViewsValue !== null && (!Number.isFinite(minViewsValue) || minViewsValue < 0)) {
      setSubmitError('Informe um número válido (maior ou igual a zero) para visualizações mínimas.')
      return
    }
    if (maxViewsValue !== null && (!Number.isFinite(maxViewsValue) || maxViewsValue < 0)) {
      setSubmitError('Informe um número válido (maior ou igual a zero) para visualizações máximas.')
      return
    }
    const effectiveMinViews = Math.max(5000, minViewsValue ?? 5000)
    if (maxViewsValue !== null && maxViewsValue < effectiveMinViews) {
      setSubmitError(
        `As visualizações máximas (${maxViewsValue.toLocaleString('pt-BR')}) devem ser maiores ou iguais ao mínimo aplicado (${effectiveMinViews.toLocaleString('pt-BR')}).`,
      )
      return
    }
    const parseOptional = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw))
    const minVsrValue = parseOptional(radarMinVsr)
    const minMultiplierValue = parseOptional(radarMinMultiplier)
    const minSubsValue = parseOptional(radarMinSubscribers)
    const maxSubsValue = parseOptional(radarMaxSubscribers)
    const optionalChecks: Array<[number | null, string]> = [
      [minVsrValue, 'VSR mínimo'],
      [minMultiplierValue, 'multiplicador mínimo'],
      [minSubsValue, 'inscritos mínimos'],
      [maxSubsValue, 'inscritos máximos'],
    ]
    for (const [value, label] of optionalChecks) {
      if (value !== null && (!Number.isFinite(value) || value < 0)) {
        setSubmitError(`Informe um número válido (maior ou igual a zero) para ${label}.`)
        return
      }
    }
    if (minSubsValue !== null && maxSubsValue !== null && maxSubsValue < minSubsValue) {
      setSubmitError('Os inscritos máximos devem ser maiores ou iguais aos inscritos mínimos.')
      return
    }
    setRunning(true)
    try {
      const { run } = await runMarketRadar({
        query: cleanQuery || undefined,
        kind,
        channel_id: selectedRadarChannelId || null,
        video_format: radarVideoFormat,
        period_days: radarPeriod === 'any' ? null : Number(radarPeriod),
        channel_size: radarChannelSize === 'all' ? null : radarChannelSize,
        min_views: effectiveMinViews,
        max_views: maxViewsValue,
        min_vsr: minVsrValue,
        min_outlier_multiplier: minMultiplierValue,
        require_confident_baseline: radarRequireConfidentBaseline,
        min_subscribers: minSubsValue,
        max_subscribers: maxSubsValue,
      })
      setSelectedId(run.id)
      setFilter('all')
      toast({
        tone: 'success',
        title: 'Pesquisa concluída',
        description: run.summary ? run.summary.slice(0, 140) : `Consulta "${cleanQuery}" processada.`,
      })
      reload()
    } catch (runError) {
      const message = getErrorMessage(runError)
      setSubmitError(message)
      toast({ tone: 'error', title: 'A pesquisa de mercado falhou', description: message })
      reload()
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <div className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
              <Radar className="h-[18px] w-[18px]" aria-hidden />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold text-ink">
                Mapa de mercado automático do canal
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">
                Selecione um canal cadastrado: o Radar analisa descrição, nicho, configurações e os
                vídeos reais do canal, identifica o segmento editorial, descobre canais semelhantes
                na YouTube Data API, seleciona os vídeos mais interessantes e aponta oportunidades
                com evidências reais.
              </p>
            </div>
          </div>

          {channels.length === 0 && !loading ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-[13px] leading-relaxed text-muted">
              Nenhum canal cadastrado ainda.{' '}
              <Link to="/canais" className="font-medium text-brand-300 hover:text-brand-200">
                Cadastre um canal em Meus Canais
              </Link>{' '}
              para gerar o mapa do mercado dele.
            </p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
              <Field label="Canal cadastrado" htmlFor="radar-map-channel">
                <Select
                  id="radar-map-channel"
                  value={selectedMapChannelId}
                  onChange={(event) => setMapChannelId(event.target.value)}
                  disabled={previewMode || mapping || loading}
                >
                  <option value="">Selecione um canal…</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.title} {channel.is_owned ? '(meu canal)' : '(concorrente)'}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Ou link, @handle ou ID do YouTube"
                htmlFor="radar-map-reference"
                hint="qualquer canal; tem prioridade sobre a seleção"
              >
                <Input
                  id="radar-map-reference"
                  value={mapReference}
                  onChange={(event) => setMapReference(event.target.value)}
                  placeholder="https://youtube.com/@canal ou @canal"
                  maxLength={300}
                  disabled={previewMode || mapping}
                />
              </Field>
              <Button
                onClick={() => void handleMapChannel()}
                loading={mapping}
                disabled={previewMode || mapping || running || (!selectedMapChannelId && mapReference.trim().length === 0)}
                title={previewMode ? 'Disponível com sessão autenticada' : undefined}
              >
                {!mapping ? <Radar className="h-4 w-4" aria-hidden /> : null}
                Mapear mercado do canal
              </Button>
            </div>
          )}

          {mapping ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-brand-400/20 bg-brand-500/[0.06] px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
              <Spinner className="mt-0.5 shrink-0" />
              <span>
                Coletando dados reais do canal, identificando o perfil e o segmento com evidências
                dos vídeos, buscando concorrentes diretos e referências de formato na YouTube Data
                API e analisando vídeos e oportunidades com DeepSeek. Aguarde…
              </span>
            </div>
          ) : null}

          {mapError ? (
            <Alert tone="danger" title="Não foi possível gerar o mapa de mercado">
              {mapError}
            </Alert>
          ) : null}

          <p className="text-[11px] leading-relaxed text-faint">
            Dados públicos reais da YouTube Data API v3 + interpretação DeepSeek (sem métricas
            estimadas) e aproveitamento dos snapshots/concorrentes já salvos. Resultados ficam salvos
            no histórico e disponíveis como contexto no Laboratório de Ideias.
          </p>
        </div>
      </Card>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4 p-5" noValidate>
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-400/20 bg-brand-500/10 text-brand-300">
              <Radar className="h-[18px] w-[18px]" aria-hidden />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold text-ink">
                Nova pesquisa de mercado
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">
                Descobre primeiro os canais editorialmente relevantes (concorrentes diretos e
                referências de formato) e depois avalia os vídeos com relevância separada do
                desempenho. Basta selecionar o canal: as consultas são geradas automaticamente pelo
                perfil editorial, sem preencher nicho ou palavras-chave.
              </p>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-[180px_1fr_220px_auto] lg:items-end">
            <Field label="Tipo de pesquisa" htmlFor="radar-kind">
              <Select
                id="radar-kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as RadarKind)}
                disabled={previewMode || running}
              >
                {researchKindOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Refinar por tema (opcional)"
              htmlFor="radar-query"
              hint={
                selectedRadarChannelId
                  ? `${query.trim().length}/120 · deixe vazio para usar o perfil do canal`
                  : `${query.trim().length}/120`
              }
            >
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-faint"
                  aria-hidden
                />
                <Input
                  id="radar-query"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={
                    selectedRadarChannelId
                      ? 'Deixe vazio para usar o perfil do canal'
                      : 'Ex.: histórias de vida, tecnologia, viagens'
                  }
                  maxLength={120}
                  className="pl-10"
                  disabled={previewMode || running}
                />
              </div>
            </Field>
            <Field label="Canal (opcional)" htmlFor="radar-channel-profile" hint="identifica o nicho automaticamente">
              <Select
                id="radar-channel-profile"
                value={selectedRadarChannelId}
                onChange={(event) => setRadarChannelId(event.target.value)}
                disabled={previewMode || running}
              >
                <option value="">Sem canal específico</option>
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.title} {channel.is_owned ? '(meu canal)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Button
              type="submit"
              loading={running}
              disabled={previewMode || running}
              title={previewMode ? 'Disponível com sessão autenticada' : undefined}
            >
              {!running ? <Search className="h-4 w-4" aria-hidden /> : null}
              Pesquisar
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Formato" htmlFor="radar-video-format">
              <Select
                id="radar-video-format"
                value={radarVideoFormat}
                onChange={(event) => setRadarVideoFormat(event.target.value as 'long' | 'short' | 'any')}
                disabled={previewMode || running}
              >
                <option value="long">Vídeos longos (sem Shorts)</option>
                <option value="short">Shorts</option>
                <option value="any">Todos os formatos</option>
              </Select>
            </Field>
            <Field label="Período de publicação" htmlFor="radar-period">
              <Select
                id="radar-period"
                value={radarPeriod}
                onChange={(event) => setRadarPeriod(event.target.value)}
                disabled={previewMode || running}
              >
                <option value="any">Qualquer período</option>
                <option value="30">Últimos 30 dias</option>
                <option value="90">Últimos 90 dias</option>
                <option value="365">Últimos 12 meses</option>
              </Select>
            </Field>
            <Field label="Tamanho do canal" htmlFor="radar-channel-size">
              <Select
                id="radar-channel-size"
                value={radarChannelSize}
                onChange={(event) => setRadarChannelSize(event.target.value)}
                disabled={previewMode || running}
              >
                <option value="all">Todos os tamanhos</option>
                <option value="novo">Novo</option>
                <option value="pequeno">Pequeno</option>
                <option value="medio">Médio</option>
                <option value="estabelecido">Estabelecido</option>
                <option value="crescendo">Em crescimento</option>
              </Select>
            </Field>
            <Field label="Visualizações mínimas" htmlFor="radar-min-views" hint="mínimo aplicado: 5.000">
              <Input
                id="radar-min-views"
                type="number"
                min={5000}
                step={1000}
                value={radarMinViews}
                onChange={(event) => setRadarMinViews(event.target.value)}
                placeholder="5000"
                disabled={previewMode || running}
              />
            </Field>
            <Field label="Visualizações máximas" htmlFor="radar-max-views" hint="opcional">
              <Input
                id="radar-max-views"
                type="number"
                min={0}
                step={1000}
                value={radarMaxViews}
                onChange={(event) => setRadarMaxViews(event.target.value)}
                placeholder="Sem limite"
                disabled={previewMode || running}
              />
            </Field>
          </div>
          <details className="rounded-xl border border-line bg-abyss-900/30">
            <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
              Filtros avançados (VSR, multiplicador de outlier e inscritos)
            </summary>
            <div className="grid gap-3 border-t border-line/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="VSR mínimo" htmlFor="radar-min-vsr">
                <Input
                  id="radar-min-vsr"
                  type="number"
                  min={0}
                  step={0.5}
                  value={radarMinVsr}
                  onChange={(event) => setRadarMinVsr(event.target.value)}
                  placeholder="Ex.: 3"
                  disabled={previewMode || running}
                />
              </Field>
              <Field label="Multiplicador mínimo" htmlFor="radar-min-multiplier">
                <Input
                  id="radar-min-multiplier"
                  type="number"
                  min={0}
                  step={0.5}
                  value={radarMinMultiplier}
                  onChange={(event) => setRadarMinMultiplier(event.target.value)}
                  placeholder="Ex.: 2"
                  disabled={previewMode || running}
                />
              </Field>
              <Field label="Inscritos mínimos" htmlFor="radar-min-subscribers">
                <Input
                  id="radar-min-subscribers"
                  type="number"
                  min={0}
                  step={1000}
                  value={radarMinSubscribers}
                  onChange={(event) => setRadarMinSubscribers(event.target.value)}
                  placeholder="Sem mínimo"
                  disabled={previewMode || running}
                />
              </Field>
              <Field label="Inscritos máximos" htmlFor="radar-max-subscribers">
                <Input
                  id="radar-max-subscribers"
                  type="number"
                  min={0}
                  step={1000}
                  value={radarMaxSubscribers}
                  onChange={(event) => setRadarMaxSubscribers(event.target.value)}
                  placeholder="Sem máximo"
                  disabled={previewMode || running}
                />
              </Field>
              <label className="flex items-center gap-2 text-[11px] text-ink-soft sm:col-span-2">
                <input
                  type="checkbox"
                  checked={radarRequireConfidentBaseline}
                  onChange={(event) => setRadarRequireConfidentBaseline(event.target.checked)}
                  disabled={previewMode || running}
                />
                Somente oportunidades com baseline confiável (≥ 3 vídeos anteriores)
              </label>
            </div>
          </details>
          <p className="text-[11px] leading-relaxed text-faint">
            O Radar retorna somente vídeos fora da curva no próprio canal (ou oportunidades promissórias
            sem baseline suficiente), acima do mínimo de visualizações e dentro do perfil editorial.
            Selecione um vídeo para enviá-lo ao Laboratório de Ideias.
          </p>

          {running ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-brand-400/20 bg-brand-500/[0.06] px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
              <Spinner className="mt-0.5 shrink-0" />
              <span>
                Etapas: perfil editorial → consultas → canais relevantes → análise do histórico dos
                canais → seleção de vídeos fora da curva acima do mínimo de visualizações. Isso pode
                levar alguns segundos.
              </span>
            </div>
          ) : null}

          {submitError ? (
            <Alert tone="danger" title="Não foi possível concluir a pesquisa">
              {submitError}
            </Alert>
          ) : null}
        </form>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
          {kindFilters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                filter === item.value
                  ? 'border-brand-400/35 bg-brand-500/15 text-brand-100'
                  : 'border-line bg-panel/60 text-muted hover:border-line-strong hover:text-ink-soft',
              )}
            >
              {item.label}
              <span className="font-mono text-[10px] text-faint tabular-nums">{counts[item.value]}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ClearModuleButton
            label="Limpar pesquisas"
            dialogTitle="Limpar histórico de pesquisas?"
            dialogDescription="Os radares, resultados, recomendações e mapas antigos serão apagados permanentemente. O perfil editorial mais recente de cada canal (último Mapa de Mercado) é preservado para continuar orientando o Radar. Ideias já criadas são preservadas. Esta ação não pode ser desfeita."
            confirmLabel="Apagar pesquisas"
            disabled={previewMode || loading || runs.length === 0}
            disabledTitle={previewMode ? 'Disponível com sessão autenticada' : 'Nenhuma pesquisa para limpar'}
            successTitle="Histórico de pesquisas limpo"
            onClear={async () => {
              await clearResearchRuns()
              setSelectedId(null)
              setFilter('all')
              reload()
            }}
          />
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar pesquisas"
            title="Atualizar pesquisas"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
        </div>
      </div>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar pesquisas">
          {error}
        </Alert>
      ) : loading ? (
        <LoadingState label="Carregando histórico de pesquisas…" />
      ) : runs.length === 0 ? (
        <EmptyState
          icon={Radar}
          title="Nenhuma pesquisa registrada"
          description="Digite um nicho, subnicho ou palavra-chave no formulário acima e clique em Pesquisar. Cada pesquisa será executada nas integrações reais e ficará salva neste histórico."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Flame}
          title="Nenhuma pesquisa neste tipo"
          description="Selecione outro filtro ou execute uma nova pesquisa."
          className="py-10"
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((run) => {
            const kindMeta = researchKindMeta[run.kind] ?? {
              label: run.kind,
              tone: 'neutral' as const,
            }
            const statusMeta = researchStatusMeta[run.status] ?? {
              label: run.status,
              tone: 'neutral' as const,
            }
            const isSelected = selectedRun?.id === run.id
            return (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedId(run.id)}
                className={cn(
                  'w-full cursor-pointer rounded-2xl border p-4 text-left transition-colors',
                  isSelected
                    ? 'border-brand-400/40 bg-brand-500/[0.06]'
                    : 'border-line bg-panel/70 hover:border-line-strong',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={kindMeta.tone}>{kindMeta.label}</Badge>
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  <span className="ml-auto text-[11px] text-faint">
                    {formatDateTime(run.created_at)}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-display text-[15px] font-semibold text-ink">{run.query}</h3>
                  <span className="text-[11px] font-medium text-brand-300">
                    {isSelected ? 'Exibindo resultado' : 'Abrir resultado'}
                  </span>
                </div>
                {run.summary ? (
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-ink-soft">
                    {run.summary}
                  </p>
                ) : null}
                {run.error_message ? (
                  <p className="mt-2 text-xs text-danger">{run.error_message}</p>
                ) : null}
              </button>
            )
          })}
        </div>
      )}

      {selectedRun ? (
        selectedRun.kind === 'channel_map' ? (
          <MarketMapView run={selectedRun} />
        ) : (
          <RadarResultView run={selectedRun} />
        )
      ) : null}
    </div>
  )
}
