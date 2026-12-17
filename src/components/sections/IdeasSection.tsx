import { useState } from 'react'
import { Lightbulb, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { IdeaFormModal } from '@/components/ideas/IdeaFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Select } from '@/components/ui/Field'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { ideaSourceLabel, ideaStatusMeta } from '@/lib/labels'
import { cn, formatDate, getErrorMessage } from '@/lib/utils'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import { deleteIdea, listIdeas, updateIdeaStatus } from '@/services/supabase/ideas'
import type { ContentIdea, IdeaWithChannel } from '@/types/domain'

type IdeaQueryData = {
  ideas: IdeaWithChannel[]
  channels: ChannelLite[]
}

const statuses = Object.keys(ideaStatusMeta) as ContentIdea['status'][]

type StatusFilter = 'all' | ContentIdea['status']

export function IdeasSection() {
  const { previewMode } = useAuth()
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
  const [modalOpen, setModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<IdeaWithChannel | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const ideas = data?.ideas ?? []
  const channels = data?.channels ?? []

  const counts: Record<StatusFilter, number> = {
    all: ideas.length,
    backlog: ideas.filter((idea) => idea.status === 'backlog').length,
    evaluating: ideas.filter((idea) => idea.status === 'evaluating').length,
    approved: ideas.filter((idea) => idea.status === 'approved').length,
    rejected: ideas.filter((idea) => idea.status === 'rejected').length,
    converted: ideas.filter((idea) => idea.status === 'converted').length,
  }
  const filtered = filter === 'all' ? ideas : ideas.filter((idea) => idea.status === filter)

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

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Gere e avalie temas manualmente desde já. A geração automática de ideias a partir de
        pesquisas reais (DeepSeek) será ativada na Fase 2.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar ideias">
          {error}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
          <FilterPill active={filter === 'all'} onClick={() => setFilter('all')} label="Todas" count={counts.all} />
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
            size="sm"
            onClick={() => setModalOpen(true)}
            disabled={previewMode}
            title={previewMode ? 'Disponível após conectar o Supabase' : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Nova ideia
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Carregando ideias…" />
      ) : ideas.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title="O laboratório está vazio"
          description="Registre uma ideia manualmente com título, gancho, ângulo e justificativa. Na Fase 2, o laboratório receberá temas gerados a partir das oportunidades do Radar de Mercado."
          action={
            <Button onClick={() => setModalOpen(true)} disabled={previewMode}>
              <Plus className="h-4 w-4" aria-hidden />
              Registrar primeira ideia
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title="Nenhuma ideia neste status"
          description="Selecione outro filtro ou registre uma nova ideia."
          className="py-10"
        />
      ) : (
        <section className="grid gap-4 lg:grid-cols-2">
          {filtered.map((idea) => {
            const statusMeta = ideaStatusMeta[idea.status]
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
                  <span className="ml-auto text-[11px] text-faint">{formatDate(idea.created_at)}</span>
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
                  {idea.opportunity_score != null ? (
                    <div>
                      <dt className="text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                        Score de oportunidade
                      </dt>
                      <dd className="mt-1 text-[13px] text-ink-soft tabular-nums">
                        {Number(idea.opportunity_score).toLocaleString('pt-BR')} / 100
                      </dd>
                    </div>
                  ) : null}
                </dl>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-faint">Status</span>
                    <Select
                      wrapperClassName="w-44"
                      className="h-8 text-xs"
                      value={idea.status}
                      disabled={previewMode || updatingId === idea.id}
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
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleteTarget(idea)}
                    disabled={previewMode}
                    className="text-faint hover:bg-danger/10 hover:text-danger"
                    aria-label={`Remover ideia ${idea.title}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              </Card>
            )
          })}
        </section>
      )}

      {modalOpen ? (
        <IdeaFormModal
          channels={channels}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false)
            reload()
          }}
        />
      ) : null}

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
