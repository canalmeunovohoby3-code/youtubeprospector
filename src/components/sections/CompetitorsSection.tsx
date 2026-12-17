import { Link } from 'react-router-dom'
import { RefreshCw, ScanSearch, Tv } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadingState } from '@/components/ui/Spinner'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { auditStatusMeta } from '@/lib/labels'
import { formatDateTime, getInitials } from '@/lib/utils'
import { listAudits } from '@/services/supabase/audits'
import { listChannels } from '@/services/supabase/channels'
import type { AuditWithChannel, ChannelWithSettings } from '@/types/domain'

type CompetitorsData = {
  audits: AuditWithChannel[]
  competitors: ChannelWithSettings[]
}

export function CompetitorsSection() {
  const { previewMode } = useAuth()
  const { data, loading, error, reload } = useQuery<CompetitorsData>(
    async () => {
      if (previewMode) return { audits: [], competitors: [] }
      const [audits, channels] = await Promise.all([listAudits(), listChannels()])
      return { audits, competitors: channels.filter((channel) => !channel.is_owned) }
    },
    [previewMode],
  )
  const audits = data?.audits ?? []
  const competitors = data?.competitors ?? []

  return (
    <div className="space-y-6">
      <Alert tone="info">
        Pesquisa de concorrentes e auditoria de canais: diagnóstico de posicionamento, padrões de
        desempenho e recomendações. A coleta e a análise automatizadas entram na Fase 2.
      </Alert>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
              Canais concorrentes cadastrados
            </h2>
            <Badge tone="neutral">{competitors.length}</Badge>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              to="/canais"
              className="text-xs font-medium text-brand-300 transition hover:text-brand-200"
            >
              Gerenciar em Meus Canais
            </Link>
            <Button
              variant="secondary"
              size="icon"
              onClick={reload}
              loading={loading}
              aria-label="Atualizar concorrentes e auditorias"
              title="Atualizar"
            >
              {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
            </Button>
          </div>
        </div>

        {loading ? null : competitors.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line bg-panel/40 px-4 py-4">
            <p className="flex items-center gap-2.5 text-[13px] text-muted">
              <Tv className="h-4 w-4 shrink-0 text-faint" aria-hidden />
              Nenhum canal concorrente cadastrado. Cadastre canais de referência para preparar as
              auditorias e o acompanhamento.
            </p>
            <Link
              to="/canais"
              className="text-xs font-medium text-brand-300 transition hover:text-brand-200"
            >
              Cadastrar concorrente
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {competitors.map((channel) => (
              <Card key={channel.id} className="flex items-center gap-3 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-gradient-to-br from-brand-600/25 to-brand-900/40 font-display text-xs font-semibold text-brand-100">
                  {getInitials(channel.title)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-ink" title={channel.title}>
                    {channel.title}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {channel.handle ?? channel.niche ?? 'Sem @handle cadastrado'}
                  </p>
                </div>
                {channel.niche ? <Badge tone="brand">{channel.niche}</Badge> : null}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
            Auditorias registradas
          </h2>
          <Badge tone="neutral">{audits.length}</Badge>
        </div>

        {error ? (
          <Alert tone="danger" title="Erro ao carregar auditorias">
            {error}
          </Alert>
        ) : loading ? (
          <LoadingState label="Carregando concorrentes…" />
        ) : audits.length === 0 ? (
          <EmptyState
            icon={ScanSearch}
            title="Nenhuma auditoria registrada"
            description="Na Fase 2, cada auditoria concluída exibirá resumo executivo, pontos fortes, fragilidades, padrões replicáveis e recomendações priorizadas por impacto."
            hint="Disponível na Fase 2"
            className="py-10"
          />
        ) : (
          <div className="space-y-3">
            {audits.map((audit) => {
              const status = auditStatusMeta[audit.status] ?? {
                label: audit.status,
                tone: 'neutral' as const,
              }
              return (
                <Card key={audit.id} className="p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    <span className="text-[13px] font-medium text-ink-soft">
                      {audit.channel?.title ?? 'Canal removido'}
                    </span>
                    {audit.channel?.handle ? (
                      <span className="text-xs text-faint">{audit.channel.handle}</span>
                    ) : null}
                    <span className="ml-auto text-[11px] text-faint">
                      {formatDateTime(audit.created_at)}
                    </span>
                  </div>
                  {audit.summary ? (
                    <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">{audit.summary}</p>
                  ) : (
                    <p className="mt-3 text-[13px] text-muted">Sem resumo disponível.</p>
                  )}
                  {audit.error_message ? (
                    <p className="mt-2 text-xs text-danger">{audit.error_message}</p>
                  ) : null}
                </Card>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
