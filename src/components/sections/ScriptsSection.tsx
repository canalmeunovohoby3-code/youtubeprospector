import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, FileText, Pencil, Plus, RefreshCw, Trash2, Video } from 'lucide-react'
import { ProjectFormModal } from '@/components/projects/ProjectFormModal'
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
import { projectFormatMeta, projectStatusMeta } from '@/lib/labels'
import { formatDate, getErrorMessage } from '@/lib/utils'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import { deleteProject, listProjects } from '@/services/supabase/projects'
import { listScripts, type ScriptWithProject } from '@/services/supabase/scripts'
import type { ProjectWithChannel, VideoProject } from '@/types/domain'

type StudioQueryData = {
  projects: ProjectWithChannel[]
  channels: ChannelLite[]
  scripts: ScriptWithProject[]
}

const scriptStatusLabel: Record<ScriptWithProject['status'], string> = {
  draft: 'Rascunho',
  review: 'Em revisão',
  approved: 'Aprovado',
  archived: 'Arquivado',
}

const scriptStatusTone: Record<ScriptWithProject['status'], 'neutral' | 'warning' | 'success' | 'brand'> = {
  draft: 'neutral',
  review: 'warning',
  approved: 'success',
  archived: 'neutral',
}

export function ScriptsSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<StudioQueryData>(
    async () => {
      if (previewMode) return { projects: [], channels: [], scripts: [] }
      const [projects, channels, scripts] = await Promise.all([
        listProjects(),
        listChannelsLite(),
        listScripts(),
      ])
      return { projects, channels, scripts }
    },
    [previewMode],
  )
  const [formState, setFormState] = useState<{ project: VideoProject | null } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithChannel | null>(null)
  const [deleting, setDeleting] = useState(false)

  const projects = data?.projects ?? []
  const channels = data?.channels ?? []
  const scripts = data?.scripts ?? []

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
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
            Projetos de vídeo
          </h2>
          <Badge tone="neutral">{projects.length}</Badge>
          <span className="hidden text-xs text-faint sm:inline">
            Estrutura narrativa · títulos · estratégia · roteiro
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={reload}
            loading={loading}
            aria-label="Atualizar projetos"
            title="Atualizar"
          >
            {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
          </Button>
          <Button
            size="sm"
            onClick={() => setFormState({ project: null })}
            disabled={previewMode}
            title={previewMode ? 'Disponível após conectar o Supabase' : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo projeto
          </Button>
        </div>
      </div>

      <Alert tone="info">
        Organize projetos, títulos, estrutura narrativa e roteiros desde já. A geração desses
        materiais pelos agentes DeepSeek será conectada na Fase 2.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar projetos">
          {error}
        </Alert>
      ) : null}

      {loading ? (
        <LoadingState label="Carregando projetos…" />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={Video}
          title="Nenhum projeto de vídeo ainda"
          description="Um projeto reúne título, estrutura narrativa, estratégia, roteiro, SEO e storyboard. Crie o primeiro para estruturar sua produção."
          action={
            <Button onClick={() => setFormState({ project: null })} disabled={previewMode}>
              <Plus className="h-4 w-4" aria-hidden />
              Criar primeiro projeto
            </Button>
          }
        />
      ) : (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const statusMeta = projectStatusMeta[project.status]
            const formatMeta = projectFormatMeta[project.format]
            return (
              <Card key={project.id} className="flex flex-col p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  <Badge tone="neutral">{formatMeta.label}</Badge>
                </div>
                <h3 className="mt-3 font-display text-[15px] leading-snug font-semibold tracking-[-0.01em] text-ink">
                  {project.title}
                </h3>
                <p className="mt-1.5 text-xs text-muted">
                  {project.channel ? project.channel.title : 'Sem canal vinculado'}
                  {project.niche ? ` · ${project.niche}` : ''}
                </p>

                <div className="mt-4 space-y-2 text-xs text-muted">
                  {project.target_keyword ? (
                    <p className="flex items-center gap-2">
                      <span className="text-faint">Palavra-chave:</span>
                      <span className="truncate text-ink-soft">{project.target_keyword}</span>
                    </p>
                  ) : null}
                  {project.content_type ? (
                    <p className="flex items-center gap-2">
                      <span className="text-faint">Tipo:</span>
                      <span className="truncate text-ink-soft">{project.content_type}</span>
                    </p>
                  ) : null}
                  <p className="flex items-center gap-2">
                    <CalendarClock className="h-3.5 w-3.5 text-faint" aria-hidden />
                    {project.planned_publish_at
                      ? `Publicação prevista: ${formatDate(project.planned_publish_at)}`
                      : 'Sem data de publicação prevista'}
                  </p>
                  <p className="flex items-center gap-2">
                    <FileText className="h-3.5 w-3.5 text-faint" aria-hidden />
                    {(project.script_count ?? 0) > 0
                      ? `${project.script_count} roteiro(s) vinculado(s)`
                      : 'Nenhum roteiro gerado ainda'}
                  </p>
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-line/70 pt-4">
                  <span className="text-[11px] text-faint">Criado em {formatDate(project.created_at)}</span>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setFormState({ project })} disabled={previewMode}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(project)}
                      disabled={previewMode}
                      className="text-faint hover:bg-danger/10 hover:text-danger"
                      aria-label={`Remover projeto ${project.title}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </div>
              </Card>
            )
          })}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-ink">
              Roteiros gerados
            </h2>
            <Badge tone="neutral">{scripts.length}</Badge>
          </div>
          <Link
            to="/produzir"
            className="text-xs font-medium text-brand-300 transition hover:text-brand-200"
          >
            Abrir Produzir
          </Link>
        </div>

        {scripts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-panel/40 px-5 py-6 text-center">
            <p className="text-[13px] text-muted">
              Nenhum roteiro gerado ainda. A produção de roteiros com DeepSeek será ativada na Fase 2.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {scripts.map((script) => (
              <Card key={script.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink-soft">
                    {script.title ?? `Roteiro v${script.version}`}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {script.project?.title ?? 'Projeto removido'} · versão {script.version} ·{' '}
                    {formatDate(script.created_at)}
                  </p>
                </div>
                <Badge tone={scriptStatusTone[script.status]}>{scriptStatusLabel[script.status]}</Badge>
              </Card>
            ))}
          </div>
        )}
      </section>

      {formState ? (
        <ProjectFormModal
          project={formState.project}
          channels={channels}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null)
            reload()
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover projeto de vídeo"
        description={
          deleteTarget
            ? `Tem certeza que deseja remover "${deleteTarget.title}"? Roteiros e cenas vinculados ao projeto também serão removidos.`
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
