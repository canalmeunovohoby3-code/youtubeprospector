import { useState } from 'react'
import { Pencil, Plus, RefreshCw, Trash2, Tv } from 'lucide-react'
import { ChannelFormModal } from '@/components/channels/ChannelFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { cn, formatDate, getErrorMessage, getInitials, isPreviewUrl } from '@/lib/utils'
import { deleteChannel, listChannels } from '@/services/supabase/channels'
import type { ChannelWithSettings } from '@/types/domain'

type FilterValue = 'all' | 'owned' | 'competitor'

const filters: { value: FilterValue; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'owned', label: 'Meus canais' },
  { value: 'competitor', label: 'Concorrentes' },
]

export function ChannelsSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<ChannelWithSettings[]>(
    () => (previewMode ? Promise.resolve([]) : listChannels()),
    [previewMode],
  )
  const [filter, setFilter] = useState<FilterValue>('all')
  const [formState, setFormState] = useState<{ channel: ChannelWithSettings | null } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ChannelWithSettings | null>(null)
  const [deleting, setDeleting] = useState(false)

  const channels = data ?? []
  const counts: Record<FilterValue, number> = {
    all: channels.length,
    owned: channels.filter((channel) => channel.is_owned).length,
    competitor: channels.filter((channel) => !channel.is_owned).length,
  }
  const filtered = channels.filter((channel) => {
    if (filter === 'all') return true
    return filter === 'owned' ? channel.is_owned : !channel.is_owned
  })

  const openCreate = () => setFormState({ channel: null })

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteChannel(deleteTarget.id)
      toast({ tone: 'success', title: 'Canal removido', description: deleteTarget.title })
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
      {error ? (
        <Alert tone="danger" title="Erro ao carregar canais">
          {error}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-panel/70 p-1">
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition',
                filter === item.value
                  ? 'bg-brand-500/15 text-brand-100 shadow-[inset_0_0_0_1px_rgba(89,166,255,0.25)]'
                  : 'text-muted hover:text-ink-soft',
              )}
            >
              {item.label}
              <span className="ml-1.5 font-mono text-[10px] text-faint tabular-nums">
                {counts[item.value]}
              </span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar canais"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button
            size="sm"
            onClick={openCreate}
            disabled={previewMode}
            title={previewMode ? 'Disponível após conectar o Supabase' : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo canal
          </Button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Carregando canais…" />
      ) : channels.length === 0 ? (
        <EmptyState
          icon={Tv}
          title="Nenhum canal cadastrado"
          description="Cadastre seu canal e canais de referência do seu nicho. Cada canal guarda identidade, público-alvo, pilares de conteúdo, tom de voz e metas próprias."
          action={
            <Button onClick={openCreate} disabled={previewMode}>
              <Plus className="h-4 w-4" aria-hidden />
              Cadastrar primeiro canal
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Tv}
          title="Nenhum canal neste filtro"
          description="Altere o filtro acima ou cadastre um novo canal para esta categoria."
          className="py-10"
        />
      ) : (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((channel) => (
            <ChannelCard
              key={channel.id}
              channel={channel}
              onEdit={() => setFormState({ channel })}
              onDelete={() => setDeleteTarget(channel)}
              disabled={previewMode}
            />
          ))}
        </section>
      )}

      {formState ? (
        <ChannelFormModal
          channel={formState.channel}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            reload()
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover canal"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover "${deleteTarget.title}"? As configurações do canal e os monitores vinculados também serão removidos.`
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

function ChannelCard({
  channel,
  onEdit,
  onDelete,
  disabled,
}: {
  channel: ChannelWithSettings
  onEdit: () => void
  onDelete: () => void
  disabled?: boolean
}) {
  const settings = channel.channel_settings
  const pillars = settings?.content_pillars ?? []
  const metaRows: { label: string; value: string | null | undefined }[] = [
    { label: 'Público-alvo', value: settings?.target_audience },
    { label: 'Tom de voz', value: settings?.tone },
    { label: 'Idioma', value: settings?.language },
    {
      label: 'Duração alvo',
      value:
        settings?.target_duration_minutes != null
          ? `${settings.target_duration_minutes} min`
          : null,
    },
    { label: 'Monetização', value: settings?.monetization_goal },
  ]
  const visibleMeta = metaRows.filter((row) => row.value)

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="p-5">
        <div className="flex items-start gap-3.5">
          {channel.thumbnail_url && isPreviewUrl(channel.thumbnail_url) ? (
            <img
              src={channel.thumbnail_url}
              alt=""
              className="h-12 w-12 shrink-0 rounded-xl border border-line object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-brand-400/25 bg-gradient-to-br from-brand-600/30 to-brand-900/40 font-display text-sm font-semibold text-brand-100">
              {getInitials(channel.title)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-[15px] font-semibold text-ink" title={channel.title}>
              {channel.title}
            </h3>
            <p className="mt-0.5 truncate text-xs text-muted">
              {channel.handle ?? channel.youtube_channel_id ?? formatDate(channel.created_at)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone={channel.is_owned ? 'success' : 'neutral'}>
                {channel.is_owned ? 'Meu canal' : 'Concorrente'}
              </Badge>
              {channel.niche ? <Badge tone="brand">{channel.niche}</Badge> : null}
            </div>
          </div>
        </div>

        {channel.description ? (
          <p className="mt-4 line-clamp-2 text-[13px] leading-relaxed text-muted">
            {channel.description}
          </p>
        ) : null}

        <div className="mt-4 border-t border-line/70 pt-4">
          {visibleMeta.length === 0 && pillars.length === 0 ? (
            <p className="text-xs leading-relaxed text-faint">
              Sem configurações estratégicas definidas. Edite o canal para orientar os agentes.
            </p>
          ) : (
            <>
              {pillars.length > 0 ? (
                <div className="mb-3.5">
                  <p className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                    Pilares de conteúdo
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {pillars.slice(0, 4).map((pillar) => (
                      <span
                        key={pillar}
                        className="rounded-lg border border-line bg-abyss-900/60 px-2 py-0.5 text-[11px] text-ink-soft"
                      >
                        {pillar}
                      </span>
                    ))}
                    {pillars.length > 4 ? (
                      <span className="px-1 py-0.5 text-[11px] text-faint">+{pillars.length - 4}</span>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                {visibleMeta.map((row) => (
                  <div key={row.label} className="min-w-0">
                    <dt className="text-[10px] tracking-wide text-faint uppercase">{row.label}</dt>
                    <dd className="mt-0.5 truncate text-xs text-ink-soft" title={row.value ?? ''}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/70 bg-abyss-900/40 px-5 py-3">
        <span className="text-[11px] text-faint">Atualizado em {formatDate(channel.updated_at)}</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={onEdit} disabled={disabled}>
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            Editar
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onDelete}
            disabled={disabled}
            className="text-faint hover:bg-danger/10 hover:text-danger"
            aria-label={`Remover canal ${channel.title}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    </Card>
  )
}
