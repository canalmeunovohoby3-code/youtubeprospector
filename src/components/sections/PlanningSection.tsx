import { useNavigate } from 'react-router-dom'
import { CalendarClock, CalendarDays, CalendarRange, Plus, RefreshCw } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadingState } from '@/components/ui/Spinner'
import { StatCard } from '@/components/ui/StatCard'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { projectFormatMeta, projectStatusMeta } from '@/lib/labels'
import { listProjects } from '@/services/supabase/projects'
import type { ProjectWithChannel } from '@/types/domain'

function startOfDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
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
  const navigate = useNavigate()
  const { data, loading, error, reload } = useQuery<ProjectWithChannel[]>(
    () => (previewMode ? Promise.resolve([]) : listProjects()),
    [previewMode],
  )

  const projects = data ?? []
  const planned = projects
    .filter((project): project is ProjectWithChannel & { planned_publish_at: string } =>
      Boolean(project.planned_publish_at),
    )
    .sort(
      (a, b) => new Date(a.planned_publish_at).getTime() - new Date(b.planned_publish_at).getTime(),
    )
  const undated = projects.filter((project) => !project.planned_publish_at)

  const today = startOfDay(new Date())
  const inSevenDays = new Date(today)
  inSevenDays.setDate(inSevenDays.getDate() + 7)
  const upcoming = planned.filter((project) => {
    const date = new Date(project.planned_publish_at)
    return date >= today && date <= inSevenDays
  })

  const goToProjects = () => navigate('/criar?aba=roteiros')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          Visão cronológica dos projetos de vídeo com data prevista de publicação.
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar planejamento"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button size="sm" onClick={goToProjects}>
            <Plus className="h-4 w-4" aria-hidden />
            Gerenciar projetos
          </Button>
        </div>
      </div>

      <Alert tone="info">
        O planejamento usa apenas as datas reais informadas nos projetos de vídeo. Sugestões
        automáticas de calendário chegam com o agente editorial nas próximas fases.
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
      ) : planned.length === 0 ? (
        <EmptyState
          icon={CalendarRange}
          title="Nenhum projeto com data prevista"
          description="Defina a data de publicação prevista ao criar ou editar um projeto de vídeo no Estúdio de Roteiros. Os projetos agendados aparecerão aqui em ordem cronológica."
          action={
            <Button onClick={goToProjects}>
              <Plus className="h-4 w-4" aria-hidden />
              Ir para projetos de vídeo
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
              return (
                <div key={project.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-soft">{project.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {project.channel ? project.channel.title : 'Sem canal vinculado'}
                    </p>
                  </div>
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                </div>
              )
            })}
          </Card>
        </section>
      ) : null}
    </div>
  )
}
