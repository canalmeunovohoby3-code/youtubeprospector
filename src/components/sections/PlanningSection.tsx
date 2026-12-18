import { useMemo, useState } from 'react'
import {
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { ProjectFormModal } from '@/components/projects/ProjectFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ClearModuleButton } from '@/components/ui/ClearModuleButton'
import { EmptyState } from '@/components/ui/EmptyState'
import { Select } from '@/components/ui/Field'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { StatCard } from '@/components/ui/StatCard'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { projectFormatMeta, projectStatusMeta } from '@/lib/labels'
import { cn, formatDateInput, formatDateTime, getErrorMessage } from '@/lib/utils'
import {
  clearProjects,
  deleteProject,
  listProjects,
  projectToInput,
  updateProject,
} from '@/services/supabase/projects'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import type { ProjectWithChannel, VideoProject } from '@/types/domain'

type PlanningData = {
  projects: ProjectWithChannel[]
  channels: ChannelLite[]
}

const statuses = Object.keys(projectStatusMeta) as VideoProject['status'][]
const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

function startOfDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function localDateKey(date: Date): string {
  return formatDateInput(date.toISOString()) || formatDateInput(date.toISOString())
}

function dateKeyFromIso(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return localDateKey(date)
}

function dateInputToIso(value: string): string | null {
  if (!value) return null
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return null
  return new Date(year, month - 1, day, 12, 0, 0).toISOString()
}

function dateParts(value: string): { day: string; month: string } {
  const date = new Date(value)
  return {
    day: new Intl.DateTimeFormat('pt-BR', { day: '2-digit' }).format(date),
    month: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(date).replace('.', '').toUpperCase(),
  }
}

export function PlanningSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<PlanningData>(
    async () => {
      if (previewMode) return { projects: [], channels: [] }
      const [projects, channels] = await Promise.all([listProjects(), listChannelsLite()])
      return { projects, channels }
    },
    [previewMode],
  )
  const projects = data?.projects ?? []
  const channels = data?.channels ?? []

  const [channelFilter, setChannelFilter] = useState('')
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [formState, setFormState] = useState<{
    project: VideoProject | null
    defaultDate?: string
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithChannel | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const filteredProjects = channelFilter
    ? projects.filter((project) => project.channel_id === channelFilter)
    : projects

  const planned = filteredProjects
    .filter((project): project is ProjectWithChannel & { planned_publish_at: string } =>
      Boolean(project.planned_publish_at),
    )
    .sort((a, b) => new Date(a.planned_publish_at).getTime() - new Date(b.planned_publish_at).getTime())
  const undated = filteredProjects.filter((project) => !project.planned_publish_at)

  const today = startOfDay(new Date())
  const inSevenDays = new Date(today)
  inSevenDays.setDate(inSevenDays.getDate() + 7)
  const upcoming = planned.filter((project) => {
    const date = new Date(project.planned_publish_at)
    return date >= today && date <= inSevenDays
  })

  const projectsByDate = useMemo(() => {
    const map = new Map<string, ProjectWithChannel[]>()
    for (const project of planned) {
      const key = dateKeyFromIso(project.planned_publish_at)
      if (!key) continue
      const list = map.get(key) ?? []
      list.push(project)
      map.set(key, list)
    }
    return map
  }, [planned])

  const calendarCells = useMemo(() => {
    const year = monthCursor.getFullYear()
    const month = monthCursor.getMonth()
    const firstWeekday = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const cells: Array<{ key: string; dateKey: string | null; day: number | null; date: Date | null }> = []
    for (let index = 0; index < firstWeekday; index += 1) {
      cells.push({ key: `blank-start-${index}`, dateKey: null, day: null, date: null })
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day)
      cells.push({ key: localDateKey(date), dateKey: localDateKey(date), day, date })
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `blank-end-${cells.length}`, dateKey: null, day: null, date: null })
    }
    return cells
  }, [monthCursor])

  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(
    monthCursor,
  )
  const todayKey = localDateKey(today)

  const changeMonth = (offset: number) => {
    setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1))
  }

  const handleQuickUpdate = async (
    project: ProjectWithChannel,
    patch: Partial<Pick<VideoProject, 'status' | 'planned_publish_at'>>,
  ) => {
    setUpdatingId(project.id)
    try {
      await updateProject(project.id, {
        ...projectToInput(project),
        ...patch,
      })
      toast({ tone: 'success', title: 'Projeto atualizado', description: project.title })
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
      await deleteProject(deleteTarget.id)
      toast({ tone: 'success', title: 'Projeto removido', description: deleteTarget.title })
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          Calendário e planejamento por canal: crie, edite, reagende, acompanhe status e exclua
          projetos. Todas as alterações são salvas no Supabase.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            wrapperClassName="w-48"
            className="h-9 text-xs"
            value={channelFilter}
            onChange={(event) => setChannelFilter(event.target.value)}
            aria-label="Filtrar planejamento por canal"
          >
            <option value="">Todos os canais</option>
            {channels.map((channel) => (
              <option key={channel.id} value={channel.id}>
                {channel.title}
              </option>
            ))}
          </Select>
          <ClearModuleButton
            label="Limpar planejamento"
            dialogTitle="Limpar projetos do planejamento?"
            dialogDescription="Todos os projetos de vídeo serão apagados permanentemente, junto com roteiros, cenas, publicações e storyboards vinculados. Ideias do Laboratório, pesquisas e canais são preservados. Esta ação não pode ser desfeita."
            confirmLabel="Apagar projetos"
            disabled={previewMode || loading || projects.length === 0}
            disabledTitle={previewMode ? 'Disponível com sessão autenticada' : 'Nenhum projeto para limpar'}
            successTitle="Projetos removidos"
            onClear={async () => {
              await clearProjects()
              setDeleteTarget(null)
              reload()
            }}
          />
          <Button variant="secondary" size="icon" onClick={reload} loading={loading} aria-label="Atualizar planejamento" title="Atualizar">
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button
            size="sm"
            onClick={() => setFormState({ project: null })}
            disabled={previewMode}
            title={previewMode ? 'Disponível com sessão autenticada' : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo projeto
          </Button>
        </div>
      </div>

      <Alert tone="info">
        Planejamento baseado nas datas reais dos projetos de vídeo. As etapas seguem o status do
        projeto (rascunho/ideia → roteiro → storyboard/produção → pronto → publicado).
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar planejamento">
          {error}
        </Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Projetos com data prevista"
          value={previewMode || loading ? '—' : planned.length}
          hint="Ordenados por publicação prevista"
          icon={CalendarRange}
          loading={loading}
        />
        <StatCard
          label="Próximos 7 dias"
          value={previewMode || loading ? '—' : upcoming.length}
          hint="Publicações previstas para esta semana"
          icon={CalendarClock}
          loading={loading}
        />
        <StatCard
          label="Sem data definida"
          value={previewMode || loading ? '—' : undated.length}
          hint="Projetos aguardando agendamento"
          icon={CalendarDays}
          loading={loading}
        />
      </section>

      {loading ? (
        <LoadingState label="Carregando planejamento…" />
      ) : (
        <>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 px-5 py-4">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-semibold text-ink">Calendário editorial</h2>
                <Badge tone="neutral">{planned.length} agendado(s)</Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <Button variant="secondary" size="icon" onClick={() => changeMonth(-1)} aria-label="Mês anterior">
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setMonthCursor(new Date(today.getFullYear(), today.getMonth(), 1))}>
                  Hoje
                </Button>
                <Button variant="secondary" size="icon" onClick={() => changeMonth(1)} aria-label="Próximo mês">
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
            <div className="p-4 sm:p-5">
              <p className="mb-3 font-display text-base font-semibold text-ink capitalize">
                {monthLabel}
              </p>
              <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold tracking-wide text-faint uppercase">
                {weekdays.map((day) => (
                  <div key={day} className="py-1">
                    {day}
                  </div>
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell) => {
                  if (!cell.date || !cell.dateKey) {
                    return <div key={cell.key} className="min-h-[92px] rounded-lg bg-abyss-900/20" />
                  }
                  const dayProjects = projectsByDate.get(cell.dateKey) ?? []
                  const isToday = cell.dateKey === todayKey
                  return (
                    <div
                      key={cell.key}
                      className={cn(
                        'flex min-h-[92px] flex-col gap-1 rounded-lg border p-1.5 transition-colors',
                        isToday
                          ? 'border-brand-400/40 bg-brand-500/[0.06]'
                          : 'border-line/70 bg-abyss-900/30',
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'text-[11px] font-medium tabular-nums',
                            isToday ? 'text-brand-200' : 'text-muted',
                          )}
                        >
                          {cell.day}
                        </span>
                        {!previewMode ? (
                          <button
                            type="button"
                            onClick={() =>
                              setFormState({ project: null, defaultDate: cell.dateKey ?? undefined })
                            }
                            className="cursor-pointer rounded px-1 text-[11px] text-faint transition hover:bg-overlay-2 hover:text-ink-soft"
                            aria-label={`Novo projeto em ${cell.dateKey}`}
                            title="Novo projeto nesta data"
                          >
                            +
                          </button>
                        ) : null}
                      </div>
                      {dayProjects.slice(0, 2).map((project) => (
                        <button
                          key={project.id}
                          type="button"
                          onClick={() => setFormState({ project })}
                          className="w-full cursor-pointer truncate rounded border border-line bg-panel/80 px-1.5 py-1 text-left text-[10px] leading-tight text-ink-soft transition hover:border-brand-400/30"
                          title={`${project.title} · ${projectStatusMeta[project.status].label}`}
                        >
                          {project.title}
                        </button>
                      ))}
                      {dayProjects.length > 2 ? (
                        <span className="px-1 text-[10px] text-faint">
                          +{dayProjects.length - 2} projeto(s)
                        </span>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </div>
          </Card>

          {planned.length === 0 ? (
            <EmptyState
              icon={CalendarRange}
              title="Nenhum projeto com data prevista"
              description="Defina a data de publicação prevista ao criar ou editar um projeto de vídeo, ou use o botão + em um dia do calendário."
              action={
                <Button onClick={() => setFormState({ project: null })} disabled={previewMode}>
                  <Plus className="h-4 w-4" aria-hidden />
                  Criar projeto
                </Button>
              }
            />
          ) : (
            <Card>
              <div className="flex items-center justify-between border-b border-line/70 px-5 py-4">
                <h2 className="font-display text-sm font-semibold text-ink">Agenda de publicação</h2>
                <Badge tone="brand">{planned.length} projeto(s)</Badge>
              </div>
              <ol className="divide-y divide-line/60">
                {planned.map((project) => {
                  const parts = dateParts(project.planned_publish_at)
                  const statusMeta = projectStatusMeta[project.status]
                  const formatMeta = projectFormatMeta[project.format]
                  const isPast = new Date(project.planned_publish_at) < today
                  const busy = updatingId === project.id
                  return (
                    <li key={project.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                      <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-line-strong bg-abyss-900/70">
                        <span className="font-display text-lg leading-none font-semibold text-ink">
                          {parts.day}
                        </span>
                        <span className="mt-1 text-[9px] font-semibold tracking-wider text-brand-300">
                          {parts.month}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{project.title}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {project.channel ? project.channel.title : 'Sem canal vinculado'}
                          {project.target_keyword ? ` · ${project.target_keyword}` : ''}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          <Badge tone="neutral">{formatMeta.label}</Badge>
                          {isPast && project.status !== 'published' ? (
                            <Badge tone="warning">Data já passou</Badge>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value={formatDateInput(project.planned_publish_at)}
                          onChange={(event) =>
                            void handleQuickUpdate(project, {
                              planned_publish_at: dateInputToIso(event.target.value),
                            })
                          }
                          disabled={previewMode || busy}
                          className="h-8 rounded-lg border border-line-strong bg-abyss-900/70 px-2.5 text-xs text-ink focus:border-brand-400/70 focus:outline-none disabled:opacity-60"
                          aria-label={`Reagendar projeto ${project.title}`}
                          title="Reagendar"
                        />
                        <Select
                          wrapperClassName="w-44"
                          className="h-8 text-xs"
                          value={project.status}
                          disabled={previewMode || busy}
                          onChange={(event) =>
                            void handleQuickUpdate(project, {
                              status: event.target.value as VideoProject['status'],
                            })
                          }
                          aria-label={`Alterar status do projeto ${project.title}`}
                        >
                          {statuses.map((status) => (
                            <option key={status} value={status}>
                              {projectStatusMeta[status].label}
                            </option>
                          ))}
                        </Select>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setFormState({ project })}
                          disabled={previewMode || busy}
                          aria-label={`Editar projeto ${project.title}`}
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(project)}
                          disabled={previewMode || busy}
                          className="text-faint hover:bg-danger/10 hover:text-danger"
                          aria-label={`Excluir projeto ${project.title}`}
                          title="Excluir"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </Card>
          )}

          {undated.length > 0 ? (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold tracking-[-0.01em] text-ink">
                  Projetos sem data prevista
                </h2>
                <Badge tone="neutral">{undated.length}</Badge>
              </div>
              <Card className="divide-y divide-line/60">
                {undated.map((project) => {
                  const statusMeta = projectStatusMeta[project.status]
                  const busy = updatingId === project.id
                  return (
                    <div key={project.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink-soft">{project.title}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {project.channel ? project.channel.title : 'Sem canal vinculado'} · criado em{' '}
                          {formatDateTime(project.created_at)}
                        </p>
                      </div>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value=""
                          onChange={(event) =>
                            void handleQuickUpdate(project, {
                              planned_publish_at: dateInputToIso(event.target.value),
                            })
                          }
                          disabled={previewMode || busy}
                          className="h-8 rounded-lg border border-line-strong bg-abyss-900/70 px-2.5 text-xs text-ink focus:border-brand-400/70 focus:outline-none disabled:opacity-60"
                          aria-label={`Agendar projeto ${project.title}`}
                          title="Definir data prevista"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setFormState({ project })}
                          disabled={previewMode || busy}
                          aria-label={`Editar projeto ${project.title}`}
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(project)}
                          disabled={previewMode || busy}
                          className="text-faint hover:bg-danger/10 hover:text-danger"
                          aria-label={`Excluir projeto ${project.title}`}
                          title="Excluir"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </Card>
            </section>
          ) : null}
        </>
      )}

      {formState ? (
        <ProjectFormModal
          project={formState.project}
          channels={channels}
          defaultPlannedDate={formState.defaultDate}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            reload()
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir projeto de vídeo"
        description={
          deleteTarget
            ? `Tem certeza que deseja excluir "${deleteTarget.title}"? Roteiros e cenas vinculados também serão removidos.`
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
