import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Lightbulb, Pencil, Plus, RefreshCw, Sparkles, Star, Trash2 } from 'lucide-react'
import type { Json } from '@/types/database'
import { IdeaFormModal } from '@/components/ideas/IdeaFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ClearModuleButton } from '@/components/ui/ClearModuleButton'
import { EmptyState } from '@/components/ui/EmptyState'
import { Field, Input, Select } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { ideaSourceLabel, ideaStatusMeta } from '@/lib/labels'
import { cn, formatDate, getErrorMessage } from '@/lib/utils'
import { analyzeIdea, generateIdeas } from '@/services/integrations/ideaLab'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import { clearIdeas, deleteIdea, listIdeas, updateIdea, updateIdeaStatus } from '@/services/supabase/ideas'
import { createProject, listProjects } from '@/services/supabase/projects'
import type { ContentIdea, IdeaWithChannel } from '@/types/domain'
import { parseIdeaAnalysis } from '@/types/ideas'

type IdeaQueryData = {
  ideas: IdeaWithChannel[]
  channels: ChannelLite[]
}

const statuses = Object.keys(ideaStatusMeta) as ContentIdea['status'][]

type StatusFilter = 'all' | 'favorites' | ContentIdea['status']

const numberFormat = new Intl.NumberFormat('pt-BR')

export function IdeasSection() {
  const { previewMode } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const focusIdeaId = searchParams.get('idea')
  const { data, loading, error, reload } = useQuery<IdeaQueryData>(
    async () => {
      if (previewMode) return { ideas: [], channels: [] }
      const [ideas, channels] = await Promise.all([listIdeas(), listChannelsLite()])
      return { ideas, channels }
    },
    [previewMode],
  )
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [formState, setFormState] = useState<{ idea: ContentIdea | null } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<IdeaWithChannel | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [convertingId, setConvertingId] = useState<string | null>(null)

  const [generateOpen, setGenerateOpen] = useState(false)
  const [genTopic, setGenTopic] = useState('')
  const [genChannelId, setGenChannelId] = useState('')
  const [genLimit, setGenLimit] = useState('4')
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)

  const ideas = data?.ideas ?? []
  const channels = data?.channels ?? []

  useEffect(() => {
    if (!focusIdeaId || !data) return
    const element = document.getElementById(`idea-card-${focusIdeaId}`)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [focusIdeaId, data])

  const counts: Record<StatusFilter, number> = {
    all: ideas.length,
    favorites: ideas.filter((idea) => idea.is_favorite).length,
    backlog: ideas.filter((idea) => idea.status === 'backlog').length,
    evaluating: ideas.filter((idea) => idea.status === 'evaluating').length,
    approved: ideas.filter((idea) => idea.status === 'approved').length,
    rejected: ideas.filter((idea) => idea.status === 'rejected').length,
    converted: ideas.filter((idea) => idea.status === 'converted').length,
  }
  const filtered =
    filter === 'all'
      ? ideas
      : filter === 'favorites'
        ? ideas.filter((idea) => idea.is_favorite)
        : ideas.filter((idea) => idea.status === filter)

  const handleStatusChange = async (idea: IdeaWithChannel, nextStatus: ContentIdea['status']) => {
    if (nextStatus === idea.status) return
    setUpdatingId(idea.id)
    try {
      await updateIdeaStatus(idea.id, nextStatus)
      toast({
        tone: 'success',
        title: 'Status atualizado',
        description: `${idea.title} → ${ideaStatusMeta[nextStatus].label}`,
      })
      reload()
    } catch (updateError) {
      toast({ tone: 'error', title: 'Não foi possível atualizar', description: getErrorMessage(updateError) })
    } finally {
      setUpdatingId(null)
    }
  }

  const handleFavorite = async (idea: IdeaWithChannel) => {
    try {
      await updateIdea(idea.id, { is_favorite: !idea.is_favorite })
      reload()
    } catch (favoriteError) {
      toast({ tone: 'error', title: 'Não foi possível favoritar', description: getErrorMessage(favoriteError) })
    }
  }

  const handleAnalyze = async (idea: IdeaWithChannel) => {
    setAnalyzingId(idea.id)
    try {
      await analyzeIdea(idea.id)
      toast({ tone: 'success', title: 'Análise concluída', description: idea.title })
      reload()
    } catch (analyzeError) {
      toast({ tone: 'error', title: 'A análise com IA falhou', description: getErrorMessage(analyzeError) })
    } finally {
      setAnalyzingId(null)
    }
  }

  const handleConvert = async (idea: IdeaWithChannel) => {
    setConvertingId(idea.id)
    try {
      const rawAnalysis =
        idea.analysis && typeof idea.analysis === 'object' && !Array.isArray(idea.analysis)
          ? (idea.analysis as Record<string, unknown>)
          : {}
      const alreadyConvertedId =
        typeof rawAnalysis.converted_project_id === 'string'
          ? rawAnalysis.converted_project_id
          : null
      const existingProjects = await listProjects()
      const existingProject =
        (alreadyConvertedId
          ? existingProjects.find((project) => project.id === alreadyConvertedId)
          : undefined) ??
        existingProjects.find((project) => {
          const projectStrategy = project.strategy
          return (
            projectStrategy !== null &&
            typeof projectStrategy === 'object' &&
            !Array.isArray(projectStrategy) &&
            (projectStrategy as Record<string, unknown>).idea_id === idea.id
          )
        })
      if (existingProject) {
        if (
          existingProject.id !== alreadyConvertedId ||
          idea.status !== 'converted'
        ) {
          await updateIdea(idea.id, {
            analysis: { ...rawAnalysis, converted_project_id: existingProject.id } as unknown as Json,
          })
          await updateIdeaStatus(idea.id, 'converted')
        }
        toast({
          tone: 'info',
          title: alreadyConvertedId ? 'Ideia já enviada ao Estúdio de Roteiros' : 'Projeto já existente reutilizado',
          description: 'Abrindo o projeto existente para evitar duplicação.',
        })
        navigate(
          `/criar?aba=roteiros&project=${encodeURIComponent(existingProject.id)}&idea=${encodeURIComponent(idea.id)}`,
        )
        return
      }
      const strategy = {
        idea_id: idea.id,
        idea_title: idea.title,
        source: idea.source,
        research_run_id: idea.research_run_id,
        channel_id: idea.channel_id,
        hook: idea.hook,
        angle: idea.angle,
        rationale: idea.rationale,
        reference: rawAnalysis.reference ?? null,
        reference_analysis: rawAnalysis.reference_analysis ?? null,
        premise: rawAnalysis.premise ?? null,
        development_summary: rawAnalysis.development_summary ?? null,
        differentiation: rawAnalysis.differentiation ?? null,
        curiosity_retention: rawAnalysis.curiosity_retention ?? null,
        strengths: rawAnalysis.strengths ?? [],
        production_challenges: rawAnalysis.production_challenges ?? [],
        identity_used: rawAnalysis.identity_used ?? null,
        analysis: rawAnalysis,
        converted_at: new Date().toISOString(),
      } as unknown as Json
      const project = await createProject({
        title: idea.title,
        channel_id: idea.channel_id,
        format: 'long_form',
        content_type: null,
        niche: null,
        target_keyword: null,
        status: 'draft',
        planned_publish_at: null,
        strategy,
      })
      await updateIdea(idea.id, {
        analysis: {
          ...rawAnalysis,
          converted_project_id: project.id,
        } as unknown as Json,
      })
      await updateIdeaStatus(idea.id, 'converted')
      toast({
        tone: 'success',
        title: 'Enviada para o Estúdio de Roteiros',
        description: `${idea.title} virou projeto com a estratégia e a referência preservadas.`,
      })
      navigate(`/criar?aba=roteiros&project=${encodeURIComponent(project.id)}&idea=${encodeURIComponent(idea.id)}`)
    } catch (convertError) {
      toast({ tone: 'error', title: 'Não foi possível enviar para Roteiros', description: getErrorMessage(convertError) })
    } finally {
      setConvertingId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteIdea(deleteTarget.id)
      toast({ tone: 'success', title: 'Ideia removida', description: deleteTarget.title })
      setDeleteTarget(null)
      reload()
    } catch (deleteError) {
      toast({ tone: 'error', title: 'Não foi possível remover', description: getErrorMessage(deleteError) })
    } finally {
      setDeleting(false)
    }
  }

  const openGenerate = () => {
    setGenError(null)
    setGenTopic('')
    setGenChannelId('')
    setGenLimit('4')
    setGenerateOpen(true)
  }

  const handleGenerate = async () => {
    setGenError(null)
    setGenerating(true)
    try {
      const result = await generateIdeas({
        topic: genTopic.trim() || undefined,
        channel_id: genChannelId || null,
        limit: Number(genLimit),
      })
      setGenerateOpen(false)
      setFilter('all')
      toast({
        tone: 'success',
        title: `${result.ideas.length} ideia(s) gerada(s)`,
        description: 'Salvas no laboratório com análise fundamentada dos dados disponíveis.',
      })
      reload()
    } catch (generateError) {
      setGenError(getErrorMessage(generateError))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Gere ideias com DeepSeek a partir de resultados reais do Radar de Mercado, dados coletados de
        concorrentes e configurações do canal — ou crie e analise ideias manualmente. A IA não deve
        inventar dados de mercado; lacunas são explicitadas na análise.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar ideias">
          {error}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
          <FilterPill active={filter === 'all'} onClick={() => setFilter('all')} label="Todas" count={counts.all} />
          <FilterPill
            active={filter === 'favorites'}
            onClick={() => setFilter('favorites')}
            label="Favoritas"
            count={counts.favorites}
          />
          {statuses.map((status) => (
            <FilterPill
              key={status}
              active={filter === status}
              onClick={() => setFilter(status)}
              label={ideaStatusMeta[status].label}
              count={counts[status]}
            />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <ClearModuleButton
            label="Limpar ideias"
            dialogTitle="Limpar Laboratório de Ideias?"
            dialogDescription="Todas as ideias do Laboratório serão apagadas permanentemente, incluindo referências e análises salvas. Projetos, roteiros e pesquisas existentes são preservados. Esta ação não pode ser desfeita."
            confirmLabel="Apagar ideias"
            disabled={previewMode || loading || ideas.length === 0}
            disabledTitle={previewMode ? 'Disponível com sessão autenticada' : 'Nenhuma ideia para limpar'}
            successTitle="Ideias removidas"
            onClear={async () => {
              await clearIdeas()
              setFilter('all')
              reload()
            }}
          />
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar ideias"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setFormState({ idea: null })}
            disabled={previewMode}
            title={previewMode ? 'Disponível com sessão autenticada' : 'Cadastro manual de ideia'}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Nova ideia
          </Button>
          <Button
            size="sm"
            onClick={openGenerate}
            disabled={previewMode}
            title={previewMode ? 'Disponível com sessão autenticada' : 'Gerar ideias com DeepSeek'}
          >
            <Sparkles className="h-4 w-4" aria-hidden />
            Gerar com IA
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Carregando ideias…" />
      ) : ideas.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title="O laboratório está vazio"
          description="Use 'Gerar com IA' para criar ideias a partir de pesquisas e concorrentes reais, ou registre uma ideia manualmente. Depois analise, favorite, aprove e transforme em projeto."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={openGenerate} disabled={previewMode}>
                <Sparkles className="h-4 w-4" aria-hidden />
                Gerar com IA
              </Button>
              <Button variant="secondary" onClick={() => setFormState({ idea: null })} disabled={previewMode}>
                <Plus className="h-4 w-4" aria-hidden />
                Nova ideia
              </Button>
            </div>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title="Nenhuma ideia neste filtro"
          description="Selecione outro filtro ou crie uma nova ideia."
          className="py-10"
        />
      ) : (
        <section className="grid gap-4 lg:grid-cols-2">
          {filtered.map((idea) => {
            const statusMeta = ideaStatusMeta[idea.status]
            const analysis = parseIdeaAnalysis(idea.analysis)
            const busy = updatingId === idea.id || analyzingId === idea.id || convertingId === idea.id
            return (
              <Card
                key={idea.id}
                id={`idea-card-${idea.id}`}
                className={cn(
                  'flex flex-col p-5',
                  focusIdeaId === idea.id && 'ring-2 ring-brand-400/60 ring-offset-2 ring-offset-abyss-950',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  <Badge tone={idea.source === 'manual' ? 'neutral' : 'brand'}>
                    {ideaSourceLabel[idea.source]}
                  </Badge>
                  {idea.channel ? (
                    <span className="text-xs text-muted">{idea.channel.title}</span>
                  ) : null}
                  {idea.opportunity_score != null ? (
                    <Badge tone="brand">Score {Number(idea.opportunity_score).toFixed(0)}/100</Badge>
                  ) : null}
                  <div className="ml-auto flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleFavorite(idea)}
                      disabled={previewMode}
                      className={cn(
                        'cursor-pointer rounded-lg p-1.5 transition-colors disabled:cursor-not-allowed',
                        idea.is_favorite
                          ? 'text-warning hover:bg-warning/10'
                          : 'text-faint hover:bg-overlay-2 hover:text-ink-soft',
                      )}
                      aria-label={idea.is_favorite ? 'Remover dos favoritos' : 'Favoritar ideia'}
                      title={idea.is_favorite ? 'Remover dos favoritos' : 'Favoritar'}
                    >
                      <Star
                        className="h-4 w-4"
                        fill={idea.is_favorite ? 'currentColor' : 'none'}
                        aria-hidden
                      />
                    </button>
                    <span className="text-[11px] text-faint">{formatDate(idea.created_at)}</span>
                  </div>
                </div>

                <h3 className="mt-3 font-display text-base leading-snug font-semibold tracking-[-0.01em] text-ink">
                  {idea.title}
                </h3>

                {analysis?.recommendation ? (
                  <div className="mt-3.5 rounded-xl border border-brand-400/25 bg-brand-500/[0.06] p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="brand">Recomendação do Radar</Badge>
                      {analysis.recommendation.priority ? (
                        <Badge tone="neutral">
                          {analysis.recommendation.priority.replaceAll('_', ' ')}
                        </Badge>
                      ) : null}
                      {analysis.recommendation.estimated_potential?.confidence ? (
                        <Badge tone="neutral">
                          Confiança {analysis.recommendation.estimated_potential.confidence}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-muted">
                      <span className="font-medium text-ink-soft">Título sugerido na recomendação:</span>{' '}
                      {analysis.recommendation.suggested_title}
                    </p>
                    {analysis.recommendation.idea ? (
                      <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                        <span className="font-medium">Ideia recomendada:</span> {analysis.recommendation.idea}
                      </p>
                    ) : null}
                    {analysis.recommendation.why_it_can_work ? (
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        <span className="font-medium text-ink-soft">Por que podia funcionar:</span>{' '}
                        {analysis.recommendation.why_it_can_work}
                      </p>
                    ) : null}
                    {analysis.recommendation.differential ? (
                      <p className="mt-1 text-xs leading-relaxed text-muted">
                        <span className="font-medium text-ink-soft">Diferencial editorial:</span>{' '}
                        {analysis.recommendation.differential}
                      </p>
                    ) : null}
                    {analysis.recommendation.opportunity_signals.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {analysis.recommendation.opportunity_signals.slice(0, 5).map((signal, index) => (
                          <span
                            key={`${signal}-${index}`}
                            className="rounded-lg border border-line bg-abyss-900/50 px-2 py-0.5 text-[11px] text-ink-soft"
                          >
                            {signal}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {analysis.recommendation.references.channels.length > 0 ||
                    analysis.recommendation.references.videos.length > 0 ? (
                      <div className="mt-2 space-y-1 text-[11px] leading-relaxed">
                        {analysis.recommendation.references.videos.slice(0, 4).map((videoRef) => (
                          <p key={videoRef.video_id} className="truncate">
                            <span className="text-faint">Vídeo ref.:</span>{' '}
                            <a
                              href={videoRef.url || `https://www.youtube.com/watch?v=${videoRef.video_id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-brand-300 hover:text-brand-200"
                            >
                              {videoRef.title}
                            </a>
                          </p>
                        ))}
                        {analysis.recommendation.references.channels.slice(0, 4).map((channelRef) => (
                          <p key={channelRef.channel_id} className="truncate">
                            <span className="text-faint">Canal ref.:</span>{' '}
                            <a
                              href={channelRef.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-brand-300 hover:text-brand-200"
                            >
                              {channelRef.title}
                            </a>
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {analysis?.reference ? (
                  <div className="mt-3.5 flex gap-3 rounded-xl border border-line bg-abyss-900/40 p-3">
                    {analysis.reference.thumbnail_url ? (
                      <a
                        href={analysis.reference.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0"
                        aria-label={`Abrir vídeo de referência ${analysis.reference.title}`}
                      >
                        <img
                          src={analysis.reference.thumbnail_url}
                          alt=""
                          loading="lazy"
                          className="h-16 w-28 rounded-lg border border-line object-cover"
                        />
                      </a>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                        Referência de mercado · ideia original, não copiada
                      </p>
                      <a
                        href={analysis.reference.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-start gap-1 text-[13px] leading-snug font-medium text-ink-soft transition hover:text-brand-200"
                      >
                        <span className="line-clamp-2">{analysis.reference.title}</span>
                        <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                      </a>
                      <p className="mt-1 text-[11px] text-muted">
                        {analysis.reference.channel_title}
                        {analysis.reference.view_count !== null
                          ? ` · ${numberFormat.format(analysis.reference.view_count)} visualizações`
                          : ''}
                        {analysis.reference.subscriber_count !== null
                          ? ` · ${numberFormat.format(analysis.reference.subscriber_count)} inscritos`
                          : ''}
                      </p>
                      {analysis.reference.attention_reason ? (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-faint">
                          Por que chamou atenção na referência: {analysis.reference.attention_reason}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {idea.hook ? (
                  <div className="mt-3.5 border-l-2 border-brand-400/60 pl-3.5">
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                      Gancho
                    </p>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-soft italic">{idea.hook}</p>
                  </div>
                ) : null}

                <dl className="mt-4 space-y-3">
                  {idea.angle ? (
                    <div>
                      <dt className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                        Ângulo
                      </dt>
                      <dd className="mt-1 text-[13px] leading-relaxed text-muted">{idea.angle}</dd>
                    </div>
                  ) : null}
                  {idea.rationale ? (
                    <div>
                      <dt className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                        Oportunidade
                      </dt>
                      <dd className="mt-1 text-[13px] leading-relaxed text-muted">{idea.rationale}</dd>
                    </div>
                  ) : null}
                </dl>

                {analysis ? (
                  <div className="mt-4 space-y-3.5 rounded-xl border border-line bg-abyss-900/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                        Ideia original gerada pela IA
                      </p>
                      {analysis.potential_score != null ? (
                        <Badge tone="brand">Potencial {analysis.potential_score}/100</Badge>
                      ) : null}
                    </div>
                    <div className="grid gap-3 text-[13px] leading-relaxed sm:grid-cols-2">
                      {analysis.premise ? (
                        <div>
                          <p className="text-[10px] tracking-wide text-faint uppercase">Premissa da história</p>
                          <p className="mt-0.5 text-ink-soft">{analysis.premise}</p>
                        </div>
                      ) : null}
                      {analysis.differentiation ? (
                        <div>
                          <p className="text-[10px] tracking-wide text-faint uppercase">Diferencial da ideia</p>
                          <p className="mt-0.5 text-ink-soft">{analysis.differentiation}</p>
                        </div>
                      ) : null}
                      {analysis.development_summary ? (
                        <div className="sm:col-span-2">
                          <p className="text-[10px] tracking-wide text-faint uppercase">Resumo do desenvolvimento</p>
                          <p className="mt-0.5 text-ink-soft">{analysis.development_summary}</p>
                        </div>
                      ) : null}
                      {analysis.curiosity_retention ? (
                        <div className="sm:col-span-2">
                          <p className="text-[10px] tracking-wide text-faint uppercase">
                            Potencial de curiosidade e retenção
                          </p>
                          <p className="mt-0.5 text-ink-soft">{analysis.curiosity_retention}</p>
                        </div>
                      ) : null}
                    </div>

                    {analysis.strengths.length > 0 || analysis.production_challenges.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {analysis.strengths.length > 0 ? (
                          <div>
                            <p className="text-[10px] tracking-wide text-success uppercase">Pontos fortes</p>
                            <ul className="mt-1 space-y-1">
                              {analysis.strengths.map((item, index) => (
                                <li key={`${item}-${index}`} className="text-[13px] leading-relaxed text-ink-soft">
                                  • {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {analysis.production_challenges.length > 0 ? (
                          <div>
                            <p className="text-[10px] tracking-wide text-warning uppercase">
                              Possíveis dificuldades de produção
                            </p>
                            <ul className="mt-1 space-y-1">
                              {analysis.production_challenges.map((item, index) => (
                                <li key={`${item}-${index}`} className="text-[13px] leading-relaxed text-muted">
                                  • {item}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {analysis.score_justification ? (
                      <div className="rounded-xl border border-brand-400/20 bg-brand-500/[0.06] p-3">
                        <p className="text-[10px] tracking-wide text-brand-300 uppercase">
                          Justificativa da nota de potencial
                        </p>
                        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
                          {analysis.score_justification}
                        </p>
                      </div>
                    ) : null}

                    {analysis.reference_analysis ? (
                      <details className="rounded-xl border border-line bg-abyss-900/30">
                        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
                          Análise da referência de mercado (usada apenas como inspiração)
                        </summary>
                        <div className="grid gap-2 border-t border-line/70 p-3 text-xs leading-relaxed sm:grid-cols-2">
                          {analysis.reference_analysis.premise ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Premissa central da referência</p>
                              <p className="text-muted">{analysis.reference_analysis.premise}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.concept ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Conceito</p>
                              <p className="text-muted">{analysis.reference_analysis.concept}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.need_emotion ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Necessidade / emoção</p>
                              <p className="text-muted">{analysis.reference_analysis.need_emotion}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.differential ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Diferencial do assunto</p>
                              <p className="text-muted">{analysis.reference_analysis.differential}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.performance_hypothesis ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Por que performou</p>
                              <p className="text-muted">{analysis.reference_analysis.performance_hypothesis}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.market_opportunity ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Oportunidade de mercado</p>
                              <p className="text-muted">{analysis.reference_analysis.market_opportunity}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.title_structure ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Estrutura do título</p>
                              <p className="text-muted">{analysis.reference_analysis.title_structure}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.thumbnail_promise ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Proposta da thumbnail</p>
                              <p className="text-muted">{analysis.reference_analysis.thumbnail_promise}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.narrative_format ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Formato narrativo</p>
                              <p className="text-muted">{analysis.reference_analysis.narrative_format}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.audience_connection ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Relação com o público do canal</p>
                              <p className="text-muted">{analysis.reference_analysis.audience_connection}</p>
                            </div>
                          ) : null}
                          {analysis.reference_analysis.learning_without_copy ? (
                            <div className="sm:col-span-2">
                              <p className="text-[10px] tracking-wide text-faint uppercase">Aprendizado sem copiar</p>
                              <p className="text-muted">{analysis.reference_analysis.learning_without_copy}</p>
                            </div>
                          ) : null}
                        </div>
                      </details>
                    ) : null}

                    {analysis.audience ||
                    analysis.interest ||
                    analysis.suggested_titles.length > 0 ||
                    analysis.approaches.length > 0 ||
                    analysis.evidence.length > 0 ||
                    analysis.risks.length > 0 ? (
                      <details className="rounded-xl border border-line bg-abyss-900/30">
                        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-ink-soft">
                          Mais detalhes (público, interesse, títulos, abordagens, evidências e riscos)
                        </summary>
                        <div className="space-y-3 border-t border-line/70 p-3">
                          <div className="grid gap-2.5 text-[13px] leading-relaxed sm:grid-cols-2">
                            {analysis.audience ? (
                              <div>
                                <p className="text-[10px] tracking-wide text-faint uppercase">Público</p>
                                <p className="text-ink-soft">{analysis.audience}</p>
                              </div>
                            ) : null}
                            {analysis.interest ? (
                              <div>
                                <p className="text-[10px] tracking-wide text-faint uppercase">Interesse</p>
                                <p className="text-ink-soft">{analysis.interest}</p>
                              </div>
                            ) : null}
                          </div>
                          {analysis.suggested_titles.length > 0 ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Títulos sugeridos</p>
                              <ul className="mt-1 space-y-1">
                                {analysis.suggested_titles.map((title, index) => (
                                  <li key={`${title}-${index}`} className="text-[13px] leading-relaxed text-ink-soft">
                                    • {title}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {analysis.approaches.length > 0 ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Abordagens</p>
                              <ul className="mt-1 space-y-1">
                                {analysis.approaches.map((approach, index) => (
                                  <li key={`${approach}-${index}`} className="text-[13px] leading-relaxed text-muted">
                                    • {approach}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {analysis.evidence.length > 0 ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Evidências usadas</p>
                              <ul className="mt-1 space-y-1">
                                {analysis.evidence.map((item, index) => (
                                  <li key={`${item}-${index}`} className="text-xs leading-relaxed text-muted">
                                    • {item}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {analysis.risks.length > 0 ? (
                            <div>
                              <p className="text-[10px] tracking-wide text-faint uppercase">Riscos / lacunas</p>
                              <ul className="mt-1 space-y-1">
                                {analysis.risks.map((risk, index) => (
                                  <li key={`${risk}-${index}`} className="text-xs leading-relaxed text-muted">
                                    • {risk}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      </details>
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-auto space-y-3 border-t border-line/70 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleAnalyze(idea)}
                      loading={analyzingId === idea.id}
                      disabled={previewMode || busy}
                    >
                      {analyzingId !== idea.id ? <Sparkles className="h-3.5 w-3.5" aria-hidden /> : null}
                      {analysis ? 'Reanalisar com IA' : 'Analisar com IA'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormState({ idea })}
                      disabled={previewMode || busy}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      Editar
                    </Button>
                    {idea.status === 'approved' ? (
                      <Button
                        size="sm"
                        onClick={() => void handleConvert(idea)}
                        loading={convertingId === idea.id}
                        disabled={previewMode || busy}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden />
                        Enviar para Estúdio de Roteiros
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(idea)}
                      disabled={previewMode || busy}
                      className="ml-auto text-faint hover:bg-danger/10 hover:text-danger"
                      aria-label={`Remover ideia ${idea.title}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-faint">Status</span>
                      <Select
                        wrapperClassName="w-44"
                        className="h-8 text-xs"
                        value={idea.status}
                        disabled={previewMode || busy}
                        onChange={(event) =>
                          void handleStatusChange(idea, event.target.value as ContentIdea['status'])
                        }
                        aria-label={`Alterar status da ideia ${idea.title}`}
                      >
                        {statuses.map((status) => (
                          <option key={status} value={status}>
                            {ideaStatusMeta[status].label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    {idea.status === 'approved' ? (
                      <span className="text-[11px] text-faint">
                        Aprovada: pronta para enviar ao Estúdio de Roteiros
                      </span>
                    ) : null}
                  </div>
                </div>
              </Card>
            )
          })}
        </section>
      )}

      {formState ? (
        <IdeaFormModal
          idea={formState.idea}
          channels={channels}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            reload()
          }}
        />
      ) : null}

      <Modal
        open={generateOpen}
        onClose={() => {
          if (!generating) setGenerateOpen(false)
        }}
        title="Gerar ideias com DeepSeek"
        description="O DeepSeek usará como contexto real as últimas pesquisas do Radar, os dados coletados de concorrentes e as configurações do canal selecionado."
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenerateOpen(false)} disabled={generating}>
              Cancelar
            </Button>
            <Button onClick={() => void handleGenerate()} loading={generating}>
              {!generating ? <Sparkles className="h-4 w-4" aria-hidden /> : null}
              Gerar ideias
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {genError ? (
            <Alert tone="danger" title="Não foi possível gerar ideias">
              {genError}
            </Alert>
          ) : null}
          <Field
            label="Tema, nicho ou palavra-chave"
            htmlFor="idea-gen-topic"
            hint="opcional se já houver pesquisas/coleta"
          >
            <Input
              id="idea-gen-topic"
              value={genTopic}
              onChange={(event) => setGenTopic(event.target.value)}
              placeholder="Ex.: finanças pessoais para iniciantes"
              maxLength={160}
              disabled={generating}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Canal" htmlFor="idea-gen-channel" hint="opcional">
              <Select
                id="idea-gen-channel"
                value={genChannelId}
                onChange={(event) => setGenChannelId(event.target.value)}
                disabled={generating}
              >
                <option value="">Sem canal específico</option>
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Quantidade de ideias" htmlFor="idea-gen-limit">
              <Select
                id="idea-gen-limit"
                value={genLimit}
                onChange={(event) => setGenLimit(event.target.value)}
                disabled={generating}
              >
                {['3', '4', '5', '6'].map((value) => (
                  <option key={value} value={value}>
                    {value} ideias
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="text-xs leading-relaxed text-faint">
            As ideias geradas são salvas automaticamente no laboratório com análise, títulos
            sugeridos e abordagens. Revise antes de aprovar.
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover ideia"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover a ideia "${deleteTarget.title}"? Esta ação não pode ser desfeita.`
            : ''
        }
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />
    </div>
  )
}

function FilterPill({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean
  onClick: () => void
  label: string
  count: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
        active
          ? 'border-brand-400/35 bg-brand-500/15 text-brand-100'
          : 'border-line bg-panel/60 text-muted hover:border-line-strong hover:text-ink-soft',
      )}
    >
      {label}
      <span className="font-mono text-[10px] text-faint tabular-nums">{count}</span>
    </button>
  )
}
