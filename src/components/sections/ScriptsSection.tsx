import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CalendarClock,
  Copy,
  Download,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react'
import { ProjectFormModal } from '@/components/projects/ProjectFormModal'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ClearModuleButton } from '@/components/ui/ClearModuleButton'
import { EmptyState } from '@/components/ui/EmptyState'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { ideaStatusMeta, projectFormatMeta, projectStatusMeta } from '@/lib/labels'
import { formatDate, getErrorMessage } from '@/lib/utils'
import { generatePublication, generateScript } from '@/services/integrations/contentStudio'
import { listChannelsLite, type ChannelLite } from '@/services/supabase/channels'
import { listIdeas } from '@/services/supabase/ideas'
import { clearProjects, deleteProject, listProjects, updateScript } from '@/services/supabase/projects'
import { listScripts, type ScriptWithProject } from '@/services/supabase/scripts'
import type { IdeaWithChannel, ProjectWithChannel, VideoProject } from '@/types/domain'

type StudioQueryData = {
  projects: ProjectWithChannel[]
  channels: ChannelLite[]
  scripts: ScriptWithProject[]
  ideas: IdeaWithChannel[]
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
  const [searchParams] = useSearchParams()
  const requestedProjectId = searchParams.get('project')
  const requestedIdeaId = searchParams.get('idea')
  const { data, loading, error, reload } = useQuery<StudioQueryData>(
    async () => {
      if (previewMode) return { projects: [], channels: [], scripts: [], ideas: [] }
      const [projects, channels, scripts, ideas] = await Promise.all([
        listProjects(),
        listChannelsLite(),
        listScripts(),
        listIdeas(),
      ])
      return { projects, channels, scripts, ideas }
    },
    [previewMode],
  )
  const [formState, setFormState] = useState<{ project: VideoProject | null } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithChannel | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null)

  const [generateProject, setGenerateProject] = useState<ProjectWithChannel | null>(null)
  const [genIdeaId, setGenIdeaId] = useState('')
  const [genTopic, setGenTopic] = useState('')
  const [genLanguage, setGenLanguage] = useState('')
  const [genDuration, setGenDuration] = useState('')
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [autoOpenedKey, setAutoOpenedKey] = useState<string | null>(null)

  const projects = data?.projects ?? []
  const channels = data?.channels ?? []
  const scripts = data?.scripts ?? []
  const ideas = data?.ideas ?? []

  useEffect(() => {
    if (!selectedScriptId && scripts.length > 0) setSelectedScriptId(scripts[0].id)
  }, [scripts, selectedScriptId])

  useEffect(() => {
    if (!requestedProjectId || !data) return
    const key = `${requestedProjectId}|${requestedIdeaId ?? ''}`
    if (autoOpenedKey === key) return
    const project = data.projects.find((item) => item.id === requestedProjectId)
    if (!project) return
    setAutoOpenedKey(key)
    setGenError(null)
    setGenerateProject(project)
    setGenIdeaId(
      requestedIdeaId && data.ideas.some((idea) => idea.id === requestedIdeaId)
        ? requestedIdeaId
        : '',
    )
    setGenTopic('')
    setGenLanguage('')
    setGenDuration('')
  }, [requestedProjectId, requestedIdeaId, data, autoOpenedKey])

  const selectedScript = scripts.find((script) => script.id === selectedScriptId) ?? scripts[0] ?? null

  const openGenerate = (project: ProjectWithChannel) => {
    setGenError(null)
    setGenIdeaId('')
    setGenTopic('')
    setGenLanguage('')
    setGenDuration('')
    setGenerateProject(project)
  }

  const handleGenerateScript = async () => {
    if (!generateProject) return
    setGenerating(true)
    setGenError(null)
    try {
      const durationNumber = genDuration.trim() ? Number(genDuration) : undefined
      if (durationNumber !== undefined && (!Number.isFinite(durationNumber) || durationNumber <= 0)) {
        setGenError('Informe uma duração válida em minutos.')
        return
      }
      const result = await generateScript({
        project_id: generateProject.id,
        idea_id: genIdeaId || null,
        topic: genTopic.trim() || undefined,
        language: genLanguage.trim() || undefined,
        duration_minutes: durationNumber,
      })
      setGenerateProject(null)
      setSelectedScriptId(result.script.id)
      toast({
        tone: 'success',
        title: `Roteiro v${result.script.version} gerado`,
        description: generateProject.title,
      })
      reload()
    } catch (generateError) {
      setGenError(getErrorMessage(generateError))
    } finally {
      setGenerating(false)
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
          <ClearModuleButton
            label="Limpar projetos e roteiros"
            dialogTitle="Limpar projetos e roteiros?"
            dialogDescription="Todos os projetos de vídeo serão apagados permanentemente, junto com seus roteiros, versões, cenas, publicações e storyboards vinculados. Ideias do Laboratório, pesquisas e canais são preservados. Esta ação não pode ser desfeita."
            confirmLabel="Apagar projetos e roteiros"
            disabled={previewMode || loading || projects.length === 0}
            disabledTitle={previewMode ? 'Disponível com sessão autenticada' : 'Nenhum projeto para limpar'}
            successTitle="Projetos e roteiros removidos"
            onClear={async () => {
              await clearProjects()
              setSelectedScriptId(null)
              setGenerateProject(null)
              reload()
            }}
          />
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
            title={previewMode ? 'Disponível com sessão autenticada' : undefined}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo projeto
          </Button>
        </div>
      </div>

      <Alert tone="info">
        Crie um projeto, escolha canal, ideia, idioma e duração e gere o roteiro completo com o
        DeepSeek. As configurações estratégicas do canal são preservadas no prompt; dados factuais
        ausentes são marcados como [DADO A CONFIRMAR].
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
          description="Um projeto reúne título, estrutura narrativa, estratégia, roteiro, SEO e storyboard. Crie o primeiro para gerar roteiros e materiais prontos para produção."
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

                <div className="mt-auto space-y-2.5 border-t border-line/70 pt-4">
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => openGenerate(project)}
                    disabled={previewMode}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden />
                    Gerar roteiro com IA
                  </Button>
                  <div className="flex items-center justify-between">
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
              Roteiros e versões
            </h2>
            <Badge tone="neutral">{scripts.length}</Badge>
          </div>
          <Link to="/produzir" className="text-xs font-medium text-brand-300 transition hover:text-brand-200">
            Abrir Produzir
          </Link>
        </div>

        {scripts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-panel/40 px-5 py-8 text-center">
            <p className="text-[13px] text-muted">
              Nenhum roteiro gerado ainda. Clique em “Gerar roteiro com IA” em um projeto acima.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {scripts.map((script) => {
              const isSelected = selectedScript?.id === script.id
              return (
                <button
                  key={script.id}
                  type="button"
                  onClick={() => setSelectedScriptId(script.id)}
                  className={
                    isSelected
                      ? 'cursor-pointer rounded-2xl border border-brand-400/40 bg-brand-500/[0.06] p-4 text-left transition'
                      : 'cursor-pointer rounded-2xl border border-line bg-panel/70 p-4 text-left transition hover:border-line-strong'
                  }
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="brand">v{script.version}</Badge>
                    <Badge tone={scriptStatusTone[script.status]}>
                      {scriptStatusLabel[script.status]}
                    </Badge>
                    <span className="ml-auto text-[11px] text-faint">{formatDate(script.created_at)}</span>
                  </div>
                  <p className="mt-2.5 line-clamp-2 text-sm font-medium text-ink-soft">
                    {script.title ?? `Roteiro v${script.version}`}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted">
                    {script.project?.title ?? 'Projeto removido'}
                    {script.channel_title ? ` · ${script.channel_title}` : ''}
                  </p>
                  <p className="mt-2 text-[11px] font-medium text-brand-300">
                    {isSelected ? 'Exibindo roteiro' : 'Abrir roteiro'}
                  </p>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {selectedScript ? (
        <ScriptEditor key={selectedScript.id} script={selectedScript} onSaved={reload} />
      ) : null}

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

      <Modal
        open={Boolean(generateProject)}
        onClose={() => {
          if (!generating) setGenerateProject(null)
        }}
        size="lg"
        title="Gerar roteiro com DeepSeek"
        description={generateProject ? `Projeto: ${generateProject.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenerateProject(null)} disabled={generating}>
              Cancelar
            </Button>
            <Button onClick={() => void handleGenerateScript()} loading={generating}>
              {!generating ? <Sparkles className="h-4 w-4" aria-hidden /> : null}
              Gerar roteiro
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {genError ? (
            <Alert tone="danger" title="Não foi possível gerar o roteiro">
              {genError}
            </Alert>
          ) : null}
          <Field label="Ideia relacionada" htmlFor="script-gen-idea" hint="opcional">
            <Select
              id="script-gen-idea"
              value={genIdeaId}
              onChange={(event) => setGenIdeaId(event.target.value)}
              disabled={generating}
            >
              <option value="">Sem ideia vinculada</option>
              {ideas
                .filter(
                  (idea) =>
                    !idea.channel_id ||
                    !generateProject?.channel_id ||
                    idea.channel_id === generateProject.channel_id,
                )
                .map((idea) => (
                  <option key={idea.id} value={idea.id}>
                    {idea.title} ({ideaStatusMeta[idea.status].label})
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Tema / foco" htmlFor="script-gen-topic" hint="opcional (padrão: título do projeto)">
            <Input
              id="script-gen-topic"
              value={genTopic}
              onChange={(event) => setGenTopic(event.target.value)}
              placeholder="Ex.: erros comuns ao começar a investir"
              maxLength={300}
              disabled={generating}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Idioma" htmlFor="script-gen-language" hint="opcional (padrão do canal)">
              <Input
                id="script-gen-language"
                value={genLanguage}
                onChange={(event) => setGenLanguage(event.target.value)}
                placeholder="pt-BR"
                maxLength={24}
                disabled={generating}
              />
            </Field>
            <Field label="Duração (minutos)" htmlFor="script-gen-duration" hint="opcional">
              <Input
                id="script-gen-duration"
                type="number"
                min={1}
                max={45}
                value={genDuration}
                onChange={(event) => setGenDuration(event.target.value)}
                placeholder="Ex.: 10"
                disabled={generating}
              />
            </Field>
          </div>
          <p className="text-xs leading-relaxed text-faint">
            Será criada uma nova versão do roteiro (as versões anteriores são preservadas). O canal,
            público-alvo, tom de voz, idioma e pilares configurados no canal são enviados ao DeepSeek.
          </p>
        </div>
      </Modal>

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

function ScriptEditor({ script, onSaved }: { script: ScriptWithProject; onSaved: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState(script.title ?? '')
  const [hook, setHook] = useState(script.hook ?? '')
  const [body, setBody] = useState(script.body ?? '')
  const [status, setStatus] = useState<ScriptWithProject['status']>(script.status)
  const [saving, setSaving] = useState(false)
  const [generatingPackage, setGeneratingPackage] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty =
    title !== (script.title ?? '') ||
    hook !== (script.hook ?? '') ||
    body !== (script.body ?? '') ||
    status !== script.status

  const outline = Array.isArray(script.outline)
    ? (script.outline as Array<Record<string, unknown>>).filter(
        (item) => typeof item === 'object' && item !== null,
      )
    : []

  const handleSave = async () => {
    setError(null)
    setSaving(true)
    try {
      await updateScript(script.id, { title: title || null, hook: hook || null, body, status })
      toast({ tone: 'success', title: 'Roteiro salvo', description: `Versão ${script.version}` })
      onSaved()
    } catch (saveError) {
      setError(getErrorMessage(saveError))
    } finally {
      setSaving(false)
    }
  }

  const scriptText = `${title || 'Roteiro'}\n\n${hook ? `GANCHO:\n${hook}\n\n` : ''}${body}`

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(scriptText)
      toast({ tone: 'success', title: 'Roteiro copiado' })
    } catch {
      toast({ tone: 'error', title: 'Não foi possível copiar para a área de transferência' })
    }
  }

  const handleExport = () => {
    const filename = `${(title || `roteiro-v${script.version}`)
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase() || 'roteiro'}-v${script.version}.md`
    const blob = new Blob([scriptText], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleGeneratePublication = async () => {
    setError(null)
    setGeneratingPackage(true)
    try {
      await generatePublication(script.id)
      toast({
        tone: 'success',
        title: 'Títulos e thumbnails gerados',
        description: 'Pacote salvo em Produzir → Publicação & Thumbnail.',
      })
      onSaved()
    } catch (packageError) {
      setError(getErrorMessage(packageError))
    } finally {
      setGeneratingPackage(false)
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/70 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">v{script.version}</Badge>
            <Badge tone={scriptStatusTone[script.status]}>
              {scriptStatusLabel[script.status]}
            </Badge>
            {dirty ? <Badge tone="warning">Alterações não salvas</Badge> : null}
          </div>
          <p className="mt-2 text-xs text-muted">
            {script.project?.title ?? 'Projeto removido'}
            {script.channel_title ? ` · ${script.channel_title}` : ''}
            {script.estimated_duration_seconds
              ? ` · ~${Math.round(script.estimated_duration_seconds / 60)} min`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void handleCopy()}>
            <Copy className="h-3.5 w-3.5" aria-hidden />
            Copiar
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExport}>
            <Download className="h-3.5 w-3.5" aria-hidden />
            Exportar .md
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleGeneratePublication()}
            loading={generatingPackage}
          >
            {!generatingPackage ? <Sparkles className="h-3.5 w-3.5" aria-hidden /> : null}
            Gerar títulos/thumbnail
          </Button>
          <Button size="sm" onClick={() => void handleSave()} loading={saving} disabled={!dirty}>
            {!saving ? <Save className="h-3.5 w-3.5" aria-hidden /> : null}
            Salvar roteiro
          </Button>
        </div>
      </div>

      {error ? (
        <Alert tone="danger" title="Erro no roteiro" className="mt-4">
          {error}
        </Alert>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="space-y-4">
          <Field label="Título de trabalho" htmlFor={`script-title-${script.id}`}>
            <Input
              id={`script-title-${script.id}`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Título do vídeo"
            />
          </Field>
          <Field label="Status" htmlFor={`script-status-${script.id}`}>
            <Select
              id={`script-status-${script.id}`}
              value={status}
              onChange={(event) => setStatus(event.target.value as ScriptWithProject['status'])}
            >
              {(Object.keys(scriptStatusLabel) as ScriptWithProject['status'][]).map((value) => (
                <option key={value} value={value}>
                  {scriptStatusLabel[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Gancho" htmlFor={`script-hook-${script.id}`}>
            <Textarea
              id={`script-hook-${script.id}`}
              value={hook}
              onChange={(event) => setHook(event.target.value)}
              className="min-h-24"
            />
          </Field>
          {outline.length > 0 ? (
            <div>
              <p className="mb-2 text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
                Estrutura narrativa
              </p>
              <ol className="space-y-2">
                {outline.map((item, index) => (
                  <li
                    key={index}
                    className="rounded-lg border border-line bg-abyss-900/40 px-3 py-2 text-xs leading-relaxed text-muted"
                  >
                    <span className="font-medium text-ink-soft">
                      {String(item.section ?? `Bloco ${index + 1}`)}
                    </span>
                    {item.summary ? <p className="mt-0.5">{String(item.summary)}</p> : null}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
        <Field label="Roteiro completo (editável)" htmlFor={`script-body-${script.id}`}>
          <Textarea
            id={`script-body-${script.id}`}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className="min-h-[460px] font-sans text-[13px] leading-relaxed"
            placeholder="O roteiro gerado aparecerá aqui..."
          />
        </Field>
      </div>
    </Card>
  )
}
