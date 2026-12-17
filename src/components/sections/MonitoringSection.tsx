import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Pause, Play, Plus, RefreshCw, Trash2, Tv } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Field, Select } from '@/components/ui/Field'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { monitorFrequencyMeta } from '@/lib/labels'
import { formatDateTime, getErrorMessage, getInitials } from '@/lib/utils'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import {
  createMonitor,
  deleteMonitor,
  listMonitors,
  updateMonitor,
} from '@/services/supabase/monitors'
import type { ChannelMonitor, MonitorWithChannel } from '@/types/domain'

type MonitorQueryData = {
  monitors: MonitorWithChannel[]
  channels: ChannelLite[]
}

const frequencies = Object.keys(monitorFrequencyMeta) as ChannelMonitor['frequency'][]

export function MonitoringSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<MonitorQueryData>(
    async () => {
      if (previewMode) return { monitors: [], channels: [] }
      const [monitors, channels] = await Promise.all([listMonitors(), listChannelsLite()])
      return { monitors, channels }
    },
    [previewMode],
  )
  const [channelId, setChannelId] = useState('')
  const [frequency, setFrequency] = useState<ChannelMonitor['frequency']>('weekly')
  const [adding, setAdding] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MonitorWithChannel | null>(null)
  const [deleting, setDeleting] = useState(false)

  const monitors = data?.monitors ?? []
  const channels = data?.channels ?? []
  const monitoredChannelIds = new Set(monitors.map((monitor) => monitor.channel_id))
  const availableChannels = channels.filter((channel) => !monitoredChannelIds.has(channel.id))

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)
    if (!channelId) {
      setFormError('Selecione um canal para monitorar.')
      return
    }
    setAdding(true)
    try {
      await createMonitor({ channel_id: channelId, frequency })
      const channel = channels.find((item) => item.id === channelId)
      toast({
        tone: 'success',
        title: 'Monitor configurado',
        description: channel ? channel.title : undefined,
      })
      setChannelId('')
      setFrequency('weekly')
      reload()
    } catch (createError) {
      setFormError(getErrorMessage(createError))
    } finally {
      setAdding(false)
    }
  }

  const handleToggle = async (monitor: MonitorWithChannel) => {
    setBusyId(monitor.id)
    try {
      await updateMonitor(monitor.id, { is_active: !monitor.is_active })
      toast({
        tone: 'success',
        title: monitor.is_active ? 'Monitor pausado' : 'Monitor reativado',
        description: monitor.channel?.title,
      })
      reload()
    } catch (updateError) {
      toast({ tone: 'error', title: 'Não foi possível atualizar', description: getErrorMessage(updateError) })
    } finally {
      setBusyId(null)
    }
  }

  const handleFrequencyChange = async (
    monitor: MonitorWithChannel,
    nextFrequency: ChannelMonitor['frequency'],
  ) => {
    if (nextFrequency === monitor.frequency) return
    setBusyId(monitor.id)
    try {
      await updateMonitor(monitor.id, { frequency: nextFrequency })
      toast({
        tone: 'success',
        title: 'Frequência atualizada',
        description: `${monitor.channel?.title ?? 'Canal'} → ${monitorFrequencyMeta[nextFrequency].label}`,
      })
      reload()
    } catch (updateError) {
      toast({ tone: 'error', title: 'Não foi possível atualizar', description: getErrorMessage(updateError) })
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteMonitor(deleteTarget.id)
      toast({
        tone: 'success',
        title: 'Monitor removido',
        description: deleteTarget.channel?.title,
      })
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
        Os monitores ficam registrados no banco e prontos para uso. A coleta automática via YouTube
        Data API e a execução agendada serão ativadas nas próximas fases. Nenhuma métrica é
        inventada.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar monitores">
          {error}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Adicionar monitor</CardTitle>
            <CardDescription>
              Escolha um canal cadastrado e a frequência desejada de verificação.
            </CardDescription>
          </div>
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar monitores"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
        </CardHeader>
        <CardContent>
          {channels.length === 0 && !loading ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] leading-relaxed text-muted">
              Você ainda não tem canais cadastrados.{' '}
              <Link to="/canais" className="font-medium text-brand-300 hover:text-brand-200">
                Cadastre um canal
              </Link>{' '}
              para começar a monitorar.
            </p>
          ) : availableChannels.length === 0 && !loading && channels.length > 0 ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] leading-relaxed text-muted">
              Todos os canais cadastrados já possuem um monitor configurado.
            </p>
          ) : (
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-[1fr_200px_auto] sm:items-end" noValidate>
              <Field label="Canal" htmlFor="monitor-channel">
                <Select
                  id="monitor-channel"
                  value={channelId}
                  onChange={(event) => setChannelId(event.target.value)}
                  disabled={previewMode || adding || loading}
                >
                  <option value="">Selecione um canal…</option>
                  {availableChannels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.title} {channel.is_owned ? '(meu canal)' : '(concorrente)'}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Frequência" htmlFor="monitor-frequency">
                <Select
                  id="monitor-frequency"
                  value={frequency}
                  onChange={(event) => setFrequency(event.target.value as ChannelMonitor['frequency'])}
                  disabled={previewMode || adding}
                >
                  {frequencies.map((value) => (
                    <option key={value} value={value}>
                      {monitorFrequencyMeta[value].label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                type="submit"
                loading={adding}
                disabled={previewMode || loading || availableChannels.length === 0}
                title={previewMode ? 'Disponível após conectar o Supabase' : undefined}
              >
                {!adding ? <Plus className="h-4 w-4" aria-hidden /> : null}
                Adicionar
              </Button>
            </form>
          )}
          {formError ? <p className="mt-3 text-sm text-danger">{formError}</p> : null}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
              Monitores configurados
            </h2>
            <Badge tone="neutral">{monitors.length}</Badge>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Carregando monitores…" />
        ) : monitors.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="Nenhum canal monitorado"
            description="Configure monitores para acompanhar crescimento, frequência de publicação e padrões de conteúdo dos canais cadastrados. O histórico de snapshots ficará disponível aqui."
            hint="Coleta automática em fase futura"
            className="py-10"
          />
        ) : (
          <div className="space-y-3">
            {monitors.map((monitor) => {
              const frequencyMeta = monitorFrequencyMeta[monitor.frequency]
              const busy = busyId === monitor.id
              return (
                <Card key={monitor.id} className="p-5">
                  <div className="flex flex-wrap items-start gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-400/25 bg-gradient-to-br from-brand-600/30 to-brand-900/40 font-display text-xs font-semibold text-brand-100">
                      {getInitials(monitor.channel?.title ?? 'Canal')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-sm font-semibold text-ink">
                          {monitor.channel?.title ?? 'Canal removido'}
                        </h3>
                        <Badge tone={monitor.is_active ? 'success' : 'neutral'}>
                          {monitor.is_active ? 'Ativo' : 'Pausado'}
                        </Badge>
                        {monitor.channel?.is_owned ? (
                          <Badge tone="brand">Meu canal</Badge>
                        ) : (
                          <Badge tone="neutral">Concorrente</Badge>
                        )}
                        <Badge tone={frequencyMeta.tone}>{frequencyMeta.label}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                        <span>
                          Última verificação:{' '}
                          <span className="text-ink-soft">
                            {monitor.last_checked_at
                              ? formatDateTime(monitor.last_checked_at)
                              : 'Ainda não verificado'}
                          </span>
                        </span>
                        <span>
                          Snapshots:{' '}
                          <span className="text-ink-soft tabular-nums">
                            {monitor.snapshot_count ?? 0}
                          </span>
                        </span>
                        <span>
                          Criado em: <span className="text-ink-soft">{formatDateTime(monitor.created_at)}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        wrapperClassName="w-32"
                        className="h-8 text-xs"
                        value={monitor.frequency}
                        disabled={previewMode || busy}
                        onChange={(event) =>
                          void handleFrequencyChange(
                            monitor,
                            event.target.value as ChannelMonitor['frequency'],
                          )
                        }
                        aria-label={`Frequência do monitor de ${monitor.channel?.title ?? 'canal'}`}
                      >
                        {frequencies.map((value) => (
                          <option key={value} value={value}>
                            {monitorFrequencyMeta[value].label}
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleToggle(monitor)}
                        disabled={previewMode || busy}
                      >
                        {monitor.is_active ? (
                          <Pause className="h-3.5 w-3.5" aria-hidden />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden />
                        )}
                        {monitor.is_active ? 'Pausar' : 'Ativar'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteTarget(monitor)}
                        disabled={previewMode || busy}
                        className="text-faint hover:bg-danger/10 hover:text-danger"
                        aria-label={`Remover monitor de ${monitor.channel?.title ?? 'canal'}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      <div className="flex items-center gap-2 text-xs text-faint">
        <Tv className="h-3.5 w-3.5" aria-hidden />
        <span>
          Os monitores estão vinculados aos canais cadastrados em{' '}
          <Link to="/canais" className="text-brand-300 hover:text-brand-200">
            Canais
          </Link>
          .
        </span>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover monitor"
        description={
          deleteTarget
            ? `Remover o monitor de "${deleteTarget.channel?.title ?? 'canal'}"? Os snapshots de métricas vinculados a ele também serão removidos.`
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
