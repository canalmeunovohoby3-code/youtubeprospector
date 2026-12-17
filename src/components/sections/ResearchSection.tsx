import { useState } from 'react'
import { Flame, Radar, RefreshCw } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadingState } from '@/components/ui/Spinner'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { researchKindMeta, researchStatusMeta } from '@/lib/labels'
import { cn, formatDateTime } from '@/lib/utils'
import { listResearchRuns } from '@/services/supabase/research'
import type { ResearchRun } from '@/types/domain'

type KindFilter = 'all' | 'niche_scan' | 'keyword_scan' | 'outlier_scan' | 'opportunity_scan' | 'competitor_scan'

const kindFilters: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'niche_scan', label: 'Nichos e subnichos' },
  { value: 'keyword_scan', label: 'Palavras-chave' },
  { value: 'outlier_scan', label: 'Vídeos fora da curva' },
  { value: 'opportunity_scan', label: 'Oportunidades' },
  { value: 'competitor_scan', label: 'Concorrentes' },
]

export function ResearchSection() {
  const { previewMode } = useAuth()
  const { data, loading, error, reload } = useQuery<ResearchRun[]>(
    () => (previewMode ? Promise.resolve([]) : listResearchRuns()),
    [previewMode],
  )
  const [filter, setFilter] = useState<KindFilter>('all')

  const runs = data ?? []
  const counts: Record<KindFilter, number> = {
    all: runs.length,
    niche_scan: 0,
    keyword_scan: 0,
    outlier_scan: 0,
    opportunity_scan: 0,
    competitor_scan: 0,
  }
  for (const run of runs) {
    if (run.kind in counts) counts[run.kind as KindFilter] += 1
  }
  const filtered = filter === 'all' ? runs : runs.filter((run) => run.kind === filter)

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Radar de Mercado: pesquisas de nichos, subnichos, palavras-chave, vídeos fora da curva e
        oportunidades. A execução (DeepSeek + Firecrawl + YouTube Data API) será ativada na Fase 2.
      </Alert>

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

      {error ? (
        <Alert tone="danger" title="Erro ao carregar pesquisas">
          {error}
        </Alert>
      ) : loading ? (
        <LoadingState label="Carregando pesquisas…" />
      ) : runs.length === 0 ? (
        <EmptyState
          icon={Radar}
          title="Nenhuma pesquisa registrada"
          description="Quando o Radar estiver ativo, cada varredura de nicho, subnicho, palavra-chave, vídeo fora da curva ou oportunidade aparecerá aqui com status, resumo interpretativo e dados coletados."
          hint="Disponível na Fase 2"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Flame}
          title="Nenhuma pesquisa neste tipo"
          description="Selecione outro filtro ou aguarde novas varreduras do Radar de Mercado."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((run) => {
            const kind = researchKindMeta[run.kind] ?? { label: run.kind, tone: 'neutral' as const }
            const status = researchStatusMeta[run.status] ?? {
              label: run.status,
              tone: 'neutral' as const,
            }
            return (
              <Card key={run.id} className="p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={kind.tone}>{kind.label}</Badge>
                  <Badge tone={status.tone}>{status.label}</Badge>
                  <span className="ml-auto text-[11px] text-faint">
                    {formatDateTime(run.created_at)}
                  </span>
                </div>
                <h3 className="mt-3 font-display text-[15px] font-semibold text-ink">{run.query}</h3>
                {run.summary ? (
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{run.summary}</p>
                ) : null}
                {run.error_message ? (
                  <p className="mt-2 text-xs text-danger">{run.error_message}</p>
                ) : null}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
