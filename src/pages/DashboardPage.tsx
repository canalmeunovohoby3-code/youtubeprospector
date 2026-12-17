import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Film,
  Lightbulb,
  PenLine,
  RefreshCw,
  Tv,
  Workflow,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { LoadingState } from '@/components/ui/Spinner'
import { StatCard } from '@/components/ui/StatCard'
import { useQuery } from '@/hooks/useQuery'
import { useAuth } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { projectStatusMeta } from '@/lib/labels'
import { formatRelativeTime } from '@/lib/utils'
import { getDashboardData, type DashboardData } from '@/services/supabase/dashboard'
import type { OperationLog } from '@/types/domain'

const actionLabels: Record<string, string> = {
  'channel.created': 'Canal cadastrado',
  'channel.updated': 'Canal atualizado',
  'channel.deleted': 'Canal removido',
  'idea.created': 'Ideia registrada',
  'idea.status_changed': 'Status de ideia atualizado',
  'idea.deleted': 'Ideia removida',
  'project.created': 'Projeto de vídeo criado',
  'project.updated': 'Projeto de vídeo atualizado',
  'project.deleted': 'Projeto de vídeo removido',
  'monitor.created': 'Monitor configurado',
  'monitor.updated': 'Monitor atualizado',
  'monitor.deleted': 'Monitor removido',
}

function logDetailTitle(log: OperationLog): string | null {
  const detail = log.detail as { title?: unknown; status?: unknown }
  if (typeof detail?.title === 'string' && detail.title.trim()) return detail.title
  if (typeof detail?.status === 'string' && detail.status.trim()) return detail.status
  return null
}

const chartPalettes = {
  dark: {
    grid: '#1a2947',
    tick: '#8699b9',
    axis: '#1a2947',
    cursorFill: 'rgba(59, 130, 246, 0.08)',
    tooltipBg: '#0b1426',
    tooltipBorder: '1px solid #253a63',
    tooltipText: '#eaf1ff',
    tooltipLabel: '#8ec5ff',
    bar: '#3b82f6',
  },
  light: {
    grid: '#e2e8f0',
    tick: '#475569',
    axis: '#cbd5e1',
    cursorFill: 'rgba(37, 99, 235, 0.07)',
    tooltipBg: '#ffffff',
    tooltipBorder: '1px solid #cbd5e1',
    tooltipText: '#0f172a',
    tooltipLabel: '#1d4ed8',
    bar: '#2563eb',
  },
} as const

export function DashboardPage() {
  const { configured, previewMode, user } = useAuth()
  const { theme } = useTheme()
  const chart = chartPalettes[theme]
  const { data, loading, error, reload } = useQuery<DashboardData | null>(
    () => (previewMode ? Promise.resolve(null) : getDashboardData()),
    [previewMode],
  )

  const counts = data?.counts
  const activity = data?.activity ?? []
  const activityTotal = activity.reduce((total, point) => total + point.count, 0)
  const recentLogs = data?.recentLogs ?? []
  const projectStatus = data?.projectStatus ?? {}
  const pipelineEntries = Object.entries(projectStatus)

  const setupItems = [
    {
      label: 'Supabase conectado',
      description: 'URL e chave pública configuradas no frontend.',
      done: configured,
      to: '/integracoes',
    },
    {
      label: 'Sessão autenticada',
      description: 'Acesso privado via Supabase Authentication.',
      done: Boolean(user),
      to: '/configuracoes',
    },
    {
      label: 'Canal cadastrado',
      description: 'Cadastre um canal próprio ou concorrente.',
      done: (counts?.channels ?? 0) > 0,
      to: '/canais',
    },
    {
      label: 'Primeiro projeto de vídeo',
      description: 'Organize o pipeline no Estúdio de Roteiros.',
      done: (counts?.projects ?? 0) > 0,
      to: '/criar?aba=roteiros',
    },
    {
      label: 'Primeira ideia registrada',
      description: 'Alimente o Laboratório de Ideias.',
      done: (counts?.ideas ?? 0) > 0,
      to: '/criar',
    },
  ]
  const setupDone = setupItems.filter((item) => item.done).length
  const setupProgress = Math.round((setupDone / setupItems.length) * 100)

  const displayValue = (value: number | undefined) =>
    loading || previewMode || value === undefined ? '—' : value

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Visão geral"
        title="Dashboard"
        description="Panorama em tempo real do seu workspace: canais, pipeline de produção, ideias e atividade recente."
        actions={
          <Button variant="secondary" size="sm" onClick={reload} loading={loading}>
            {!loading ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
            Atualizar
          </Button>
        }
      />

      {error ? (
        <Alert tone="danger" title="Não foi possível carregar o dashboard">
          {error}
        </Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Canais no workspace"
          value={displayValue(counts?.channels)}
          hint={
            previewMode
              ? 'Disponível com sessão autenticada'
              : counts
                ? `${counts.ownedChannels} próprio(s) · ${counts.competitorChannels} concorrente(s)`
                : 'Carregando…'
          }
          icon={Tv}
          loading={loading}
        />
        <StatCard
          label="Projetos de vídeo"
          value={displayValue(counts?.projects)}
          hint={
            previewMode
              ? 'Disponível com sessão autenticada'
              : counts && counts.projects > 0
                ? `${pipelineEntries.length} etapa(s) do pipeline em uso`
                : 'Nenhum projeto criado ainda'
          }
          icon={Film}
          loading={loading}
        />
        <StatCard
          label="Ideias de conteúdo"
          value={displayValue(counts?.ideas)}
          hint={
            previewMode
              ? 'Disponível com sessão autenticada'
              : counts && counts.ideas > 0
                ? 'No Laboratório de Ideias'
                : 'Nenhuma ideia registrada ainda'
          }
          icon={Lightbulb}
          loading={loading}
        />
        <StatCard
          label="Roteiros produzidos"
          value={displayValue(counts?.scripts)}
          hint={
            previewMode
              ? 'Disponível com sessão autenticada'
              : counts && counts.scripts > 0
                ? 'Roteiros vinculados aos projetos'
                : 'Produção de roteiros chega na Fase 2'
          }
          icon={PenLine}
          loading={loading}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Atividade dos últimos 7 dias</CardTitle>
              <CardDescription>
                Operações registradas no histórico do workspace (cadastros, edições e exclusões).
              </CardDescription>
            </div>
            <Badge tone={activityTotal > 0 ? 'brand' : 'neutral'}>
              {activityTotal} operação(ões)
            </Badge>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="h-[240px] animate-pulse-soft rounded-xl border border-line/60 bg-abyss-900/40" />
            ) : activityTotal === 0 ? (
              <div className="flex h-[240px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line bg-abyss-900/30 text-center">
                <Activity className="h-6 w-6 text-faint" aria-hidden />
                <div>
                  <p className="text-sm font-medium text-ink-soft">Sem operações registradas</p>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">
                    A atividade aparece aqui conforme você cadastra canais, ideias e projetos.
                  </p>
                </div>
              </div>
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activity} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: chart.tick, fontSize: 11 }}
                      axisLine={{ stroke: chart.axis }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: chart.tick, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: chart.cursorFill }}
                      contentStyle={{
                        background: chart.tooltipBg,
                        border: chart.tooltipBorder,
                        borderRadius: 12,
                        fontSize: 12,
                        color: chart.tooltipText,
                      }}
                      labelStyle={{ color: chart.tooltipLabel, marginBottom: 4 }}
                      formatter={(value) => [`${value} operação(ões)`, 'Atividade']}
                    />
                    <Bar dataKey="count" fill={chart.bar} radius={[6, 6, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Configuração da plataforma</CardTitle>
              <CardDescription>Checklist real do estágio atual do seu ambiente.</CardDescription>
            </div>
            <Badge tone={setupProgress === 100 ? 'success' : 'brand'}>{setupProgress}%</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-1.5 overflow-hidden rounded-full bg-abyss-700">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-300 transition-all duration-500"
                style={{ width: `${setupProgress}%` }}
              />
            </div>
            <ul className="space-y-3">
              {setupItems.map((item) => (
                <li key={item.label} className="flex items-start gap-3">
                  {item.done ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-faint" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={item.done ? 'text-[13px] font-medium text-ink-soft' : 'text-[13px] font-medium text-muted'}>
                      {item.label}
                    </p>
                    <p className="text-xs leading-relaxed text-faint">{item.description}</p>
                  </div>
                  {!item.done ? (
                    <Link
                      to={item.to}
                      className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-brand-300 transition hover:text-brand-200"
                    >
                      Abrir
                      <ArrowUpRight className="h-3 w-3" aria-hidden />
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Pipeline de produção</CardTitle>
              <CardDescription>Distribuição real dos projetos por etapa.</CardDescription>
            </div>
            <Workflow className="h-4 w-4 text-faint" aria-hidden />
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingState label="Carregando pipeline…" />
            ) : pipelineEntries.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
                Nenhum projeto no pipeline. Crie o primeiro no{' '}
                <Link to="/criar?aba=roteiros" className="text-brand-300 hover:text-brand-200">
                  Estúdio de Roteiros
                </Link>
                .
              </p>
            ) : (
              <ul className="space-y-3.5">
                {Object.entries(projectStatusMeta).map(([status, meta]) => {
                  const count = projectStatus[status] ?? 0
                  if (count === 0) return null
                  const total = counts?.projects ?? 0
                  const percent = total > 0 ? Math.round((count / total) * 100) : 0
                  return (
                    <li key={status}>
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="text-ink-soft">{meta.label}</span>
                        <span className="font-mono text-faint tabular-nums">
                          {count} · {percent}%
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-abyss-700">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-400"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Atividade recente</CardTitle>
              <CardDescription>Últimas operações registradas no workspace.</CardDescription>
            </div>
            <Badge tone="neutral">{recentLogs.length}</Badge>
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingState label="Carregando atividade…" />
            ) : recentLogs.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="Nenhuma operação registrada"
                description="Cadastros, edições e exclusões de canais, ideias, projetos e monitores aparecem aqui automaticamente."
                className="border-0 bg-transparent py-10"
              />
            ) : (
              <ul className="divide-y divide-line/60">
                {recentLogs.map((log) => {
                  const detail = logDetailTitle(log)
                  return (
                    <li key={log.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      <span
                        className={
                          log.status === 'error'
                            ? 'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-danger'
                            : log.status === 'info'
                              ? 'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-400'
                              : 'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success'
                        }
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-ink-soft">
                          {actionLabels[log.action] ?? log.action}
                        </p>
                        {detail ? (
                          <p className="truncate text-xs text-muted">{detail}</p>
                        ) : null}
                      </div>
                      <time
                        dateTime={log.created_at}
                        className="shrink-0 text-[11px] text-faint"
                        title={new Date(log.created_at).toLocaleString('pt-BR')}
                      >
                        {formatRelativeTime(log.created_at)}
                      </time>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
