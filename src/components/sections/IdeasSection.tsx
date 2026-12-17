import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lightbulb, Pencil, Plus, RefreshCw, Sparkles, Star, Trash2 } from 'lucide-react'
import { IdeaFormModal } from '@/components/ideas/IdeaFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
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
import { deleteIdea, listIdeas, updateIdea, updateIdeaStatus } from '@/services/supabase/ideas'
import { createProject } from '@/services/supabase/projects'
import type { ContentIdea, IdeaWithChannel } from '@/types/domain'
import { parseIdeaAnalysis } from '@/types/ideas'

type IdeaQueryData = {
  ideas: IdeaWithChannel[]
  channels: ChannelLite[]
}

const statuses = Object.keys(ideaStatusMeta) as ContentIdea['status'][]

type StatusFilter = 'all' | 'favorites' | ContentIdea['status']

export function IdeasSection() {
  const { previewMode } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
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
      await createProject({
        title: idea.title,
        channel_id: idea.channel_id,
        format: 'long_form',
        content_type: null,
        niche: null,
        target_keyword: null,
        status: 'draft',
        planned_publish_at: null,
      })
      await updateIdeaStatus(idea.id, 'converted')
      toast({
        tone: 'success',
        title: 'Projeto criado',
        description: `${idea.title} foi enviada para o Estúdio de Roteiros.`,
      })
      navigate('/criar?aba=roteiros')
    } catch (convertError) {
      toast({ tone: 'error', title: 'Não foi possível criar o projeto', description: getErrorMessage(convertError) })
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
              <Card key={idea.id} className="flex flex-col p-5">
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
                  <div className="mt-4 space-y-3 rounded-xl border border-line bg-abyss-900/40 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                        Análise da IA
                      </p>
                      {analysis.potential_score != null ? (
                        <Badge tone="brand">Potencial {analysis.potential_score}/100 (estimativa)</Badge>
                      ) : null}
                    </div>
                    <div className="grid gap-2.5 text-[13px] leading-relaxed sm:grid-cols-2">
                      {analysis.differentiation ? (
                        <div>
                          <p className="text-[10px] tracking-wide text-faint uppercase">Diferenciação</p>
                          <p className="text-ink-soft">{analysis.differentiation}</p>
                        </div>
                      ) : null}
                      {analysis.audience ? (
                        <div>
                          <p className="text-[10px] tracking-wide text-faint uppercase">Público</p>
                          <p className="text-ink-soft">{analysis.audience}</p>
                        </div>
                      ) : null}
                      {analysis.interest ? (
                        <div className="sm:col-span-2">
                          <p className="text-[10px] tracking-wide text-faint uppercase">Interesse</p>
                          <p className="text-ink-soft">{analysis.interest}</p>
                        </div>
                      ) : null}
                    </div>
                    {analysis.suggested_titles.length > 0 ? (
                      <div>
                        <p className="text-[10px] tracking-wide text-faint uppercase">
                          Títulos sugeridos
                        </p>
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
                        <p className="text-[10px] tracking-wide text-faint uppercase">
                          Evidências usadas
                        </p>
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
                        <p className="text-[10px] tracking-wide text-faint uppercase">
                          Riscos / lacunas
                        </p>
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
                        Criar projeto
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
                        Aprovada: pronta para virar projeto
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
