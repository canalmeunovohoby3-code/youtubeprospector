import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowUp,
  Clapperboard,
  Copy,
  Image as ImageIcon,
  Layers,
  Mic,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { ClearModuleButton } from '@/components/ui/ClearModuleButton'
import { EmptyState } from '@/components/ui/EmptyState'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { ConfirmDialog } from '@/components/ui/Modal'
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { getErrorMessage } from '@/lib/utils'
import { generateStoryboard, reorderScenes } from '@/services/integrations/contentStudio'
import {
  deleteScene,
  insertScene,
  listScenesWithContext,
  updateScene,
  type SceneWithContext,
} from '@/services/supabase/scenes'
import { clearProjects } from '@/services/supabase/projects'
import { listScripts, type ScriptWithProject } from '@/services/supabase/scripts'

type StoryboardData = {
  scripts: ScriptWithProject[]
  scenes: SceneWithContext[]
}

export function StoryboardSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<StoryboardData>(
    async () => {
      if (previewMode) return { scripts: [], scenes: [] }
      const [scripts, scenes] = await Promise.all([listScripts(), listScenesWithContext()])
      return { scripts, scenes }
    },
    [previewMode],
  )
  const scripts = data?.scripts ?? []
  const allScenes = data?.scenes ?? []

  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmRegenerate, setConfirmRegenerate] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<SceneWithContext | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!selectedScriptId && scripts.length > 0) setSelectedScriptId(scripts[0].id)
  }, [scripts, selectedScriptId])

  const selectedScript = scripts.find((script) => script.id === selectedScriptId) ?? scripts[0] ?? null
  const scriptScenes = selectedScript
    ? allScenes
        .filter((scene) => scene.script_id === selectedScript.id)
        .sort((a, b) => a.position - b.position)
    : []

  const styleBible =
    selectedScript?.seo &&
    typeof selectedScript.seo === 'object' &&
    !Array.isArray(selectedScript.seo) &&
    typeof (selectedScript.seo as Record<string, unknown>).storyboard_style_bible === 'string'
      ? String((selectedScript.seo as Record<string, unknown>).storyboard_style_bible)
      : null

  const runGenerate = async () => {
    if (!selectedScript) return
    setConfirmRegenerate(false)
    setGenerating(true)
    setActionError(null)
    try {
      const result = await generateStoryboard(selectedScript.id)
      toast({
        tone: 'success',
        title: 'Storyboard gerado',
        description: `${result.scenes.length} cena(s) com narração exata e prompts visuais.`,
      })
      reload()
    } catch (generateError) {
      setActionError(getErrorMessage(generateError))
    } finally {
      setGenerating(false)
    }
  }

  const handleMove = async (sceneId: string, direction: -1 | 1) => {
    if (!selectedScript) return
    const index = scriptScenes.findIndex((scene) => scene.id === sceneId)
    const swapIndex = index + direction
    if (index < 0 || swapIndex < 0 || swapIndex >= scriptScenes.length) return
    const ordered = [...scriptScenes]
    const [moved] = ordered.splice(index, 1)
    ordered.splice(swapIndex, 0, moved)
    setBusy(true)
    setActionError(null)
    try {
      await reorderScenes(
        selectedScript.id,
        ordered.map((scene) => scene.id),
      )
      reload()
    } catch (moveError) {
      setActionError(getErrorMessage(moveError))
    } finally {
      setBusy(false)
    }
  }

  const handleAddScene = async () => {
    if (!selectedScript) return
    setBusy(true)
    setActionError(null)
    try {
      const nextPosition = scriptScenes.reduce((max, scene) => Math.max(max, scene.position), 0) + 1
      await insertScene({
        script_id: selectedScript.id,
        position: nextPosition,
        narration: '',
        visual_description: null,
        image_prompt: null,
        negative_prompt: null,
        camera_notes: null,
        duration_seconds: null,
      })
      toast({ tone: 'success', title: 'Cena adicionada', description: 'Edite a narração e o prompt.' })
      reload()
    } catch (addError) {
      setActionError(getErrorMessage(addError))
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteScene = async () => {
    if (!deleteTarget || !selectedScript) return
    setDeleting(true)
    try {
      await deleteScene(deleteTarget.id)
      const remaining = scriptScenes.filter((scene) => scene.id !== deleteTarget.id)
      if (remaining.length > 0) {
        await reorderScenes(
          selectedScript.id,
          remaining.map((scene) => scene.id),
        )
      }
      toast({ tone: 'success', title: `Cena ${deleteTarget.position} removida` })
      setDeleteTarget(null)
      reload()
    } catch (deleteError) {
      toast({ tone: 'error', title: 'Não foi possível remover a cena', description: getErrorMessage(deleteError) })
    } finally {
      setDeleting(false)
    }
  }

  const handleCopyAllPrompts = async () => {
    try {
      const text = scriptScenes
        .filter((scene) => scene.image_prompt?.trim())
        .map((scene) => `Cena ${scene.position}\n${scene.narration}\nPrompt: ${scene.image_prompt}`)
        .join('\n\n---\n\n')
      if (!text) {
        toast({ tone: 'info', title: 'Nenhum prompt de imagem para copiar ainda' })
        return
      }
      await navigator.clipboard.writeText(text)
      toast({ tone: 'success', title: 'Prompts copiados em conjunto' })
    } catch {
      toast({ tone: 'error', title: 'Não foi possível copiar para a área de transferência' })
    }
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        O roteiro é dividido em trechos exatos da narração e o DeepSeek cria a descrição visual e o
        prompt de imagem correspondente a cada trecho, com coerência visual entre cenas. Você pode
        editar, adicionar, excluir, reordenar e copiar prompts; tudo fica salvo no Supabase.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar storyboard">
          {error}
        </Alert>
      ) : null}

      {loading ? (
        <LoadingState label="Carregando storyboards…" />
      ) : scripts.length === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title="Nenhum roteiro disponível"
          description="Gere um roteiro no Estúdio de Roteiros para depois criar o storyboard com cenas e prompts de imagem."
          action={
            <Link
              to="/criar?aba=roteiros"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-brand-400/30 bg-brand-600 px-4 text-sm font-medium text-white transition hover:bg-brand-500"
            >
              Ir para o Estúdio de Roteiros
            </Link>
          }
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Storyboard e prompts de imagem</CardTitle>
                <CardDescription>
                  Escolha um roteiro e gere o storyboard; cada cena preserva o trecho exato da
                  narração e recebe seu prompt visual correspondente.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <ClearModuleButton
                  label="Limpar storyboards"
                  dialogTitle="Limpar projetos, roteiros e storyboards?"
                  dialogDescription="Todos os projetos de vídeo serão apagados permanentemente, junto com roteiros, cenas, publicações e storyboards vinculados. Ideias do Laboratório, pesquisas e canais são preservados. Esta ação não pode ser desfeita."
                  confirmLabel="Apagar storyboards"
                  disabled={previewMode || loading || scripts.length === 0}
                  disabledTitle={previewMode ? 'Disponível com sessão autenticada' : 'Nenhum storyboard para limpar'}
                  successTitle="Storyboards removidos"
                  onClear={async () => {
                    await clearProjects()
                    setSelectedScriptId(null)
                    reload()
                  }}
                />
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={reload}
                  loading={loading}
                  aria-label="Atualizar storyboards"
                  title="Atualizar"
                >
                  {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
              <Field label="Roteiro" htmlFor="storyboard-script">
                <Select
                  id="storyboard-script"
                  value={selectedScript?.id ?? ''}
                  onChange={(event) => setSelectedScriptId(event.target.value)}
                >
                  {scripts.map((script) => (
                    <option key={script.id} value={script.id}>
                      {script.project?.title ?? 'Projeto'} · v{script.version} ·{' '}
                      {script.channel_title ?? 'sem canal'}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                onClick={() => {
                  if (scriptScenes.length > 0) setConfirmRegenerate(true)
                  else void runGenerate()
                }}
                loading={generating}
                disabled={previewMode || !selectedScript}
              >
                {!generating ? <Sparkles className="h-4 w-4" aria-hidden /> : null}
                {scriptScenes.length > 0 ? 'Regerar storyboard com IA' : 'Gerar storyboard com IA'}
              </Button>
            </CardContent>
          </Card>

          {actionError ? (
            <Alert tone="danger" title="Ação não concluída">
              {actionError}
            </Alert>
          ) : null}

          {selectedScript ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-sm font-semibold text-ink">
                    {selectedScript.project?.title ?? 'Projeto'} · v{selectedScript.version}
                  </h3>
                  <Badge tone="neutral">{scriptScenes.length} cena(s)</Badge>
                  <div className="hidden flex-wrap items-center gap-2 text-xs text-muted md:flex">
                    <span className="inline-flex items-center gap-1">
                      <Mic className="h-3.5 w-3.5 text-faint" aria-hidden /> narração exata
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5 text-faint" aria-hidden /> prompt por cena
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5 text-faint" aria-hidden /> consistência visual
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void handleCopyAllPrompts()}>
                    <Copy className="h-3.5 w-3.5" aria-hidden />
                    Copiar todos os prompts
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleAddScene()}
                    disabled={previewMode || busy}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden />
                    Adicionar cena
                  </Button>
                </div>
              </div>

              {styleBible ? (
                <div className="rounded-xl border border-line bg-abyss-900/40 px-4 py-3 text-xs leading-relaxed text-muted">
                  <span className="font-semibold tracking-wide text-ink-soft uppercase">
                    Guia visual consistente:{' '}
                  </span>
                  {styleBible}
                </div>
              ) : null}

              {scriptScenes.length === 0 ? (
                <EmptyState
                  icon={Clapperboard}
                  title="Nenhuma cena de storyboard ainda"
                  description="Clique em “Gerar storyboard com IA” para dividir a narração deste roteiro em cenas com prompts visuais correspondentes."
                />
              ) : (
                <div className="space-y-3">
                  {scriptScenes.map((scene, index) => (
                    <SceneEditorCard
                      key={`${scene.id}-${scene.updated_at}`}
                      scene={scene}
                      isFirst={index === 0}
                      isLast={index === scriptScenes.length - 1}
                      busy={busy || previewMode}
                      onMove={(direction) => void handleMove(scene.id, direction)}
                      onDelete={() => setDeleteTarget(scene)}
                      onChanged={reload}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={confirmRegenerate}
        title="Regerar storyboard"
        description="Isso substituirá todas as cenas atuais deste roteiro por um novo storyboard gerado pelo DeepSeek. Deseja continuar?"
        confirmLabel="Regerar"
        loading={generating}
        onConfirm={() => void runGenerate()}
        onClose={() => {
          if (!generating) setConfirmRegenerate(false)
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover cena"
        description={
          deleteTarget
            ? `Remover a cena ${deleteTarget.position}? As cenas seguintes serão renumeradas.`
            : ''
        }
        loading={deleting}
        onConfirm={() => void handleDeleteScene()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />
    </div>
  )
}

function SceneEditorCard({
  scene,
  isFirst,
  isLast,
  busy,
  onMove,
  onDelete,
  onChanged,
}: {
  scene: SceneWithContext
  isFirst: boolean
  isLast: boolean
  busy: boolean
  onMove: (direction: -1 | 1) => void
  onDelete: () => void
  onChanged: () => void
}) {
  const toast = useToast()
  const [narration, setNarration] = useState(scene.narration)
  const [visualDescription, setVisualDescription] = useState(scene.visual_description ?? '')
  const [imagePrompt, setImagePrompt] = useState(scene.image_prompt ?? '')
  const [negativePrompt, setNegativePrompt] = useState(scene.negative_prompt ?? '')
  const [cameraNotes, setCameraNotes] = useState(scene.camera_notes ?? '')
  const [duration, setDuration] = useState(
    scene.duration_seconds != null ? String(scene.duration_seconds) : '',
  )
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      const durationNumber = duration.trim() ? Number(duration) : null
      await updateScene(scene.id, {
        narration,
        visual_description: visualDescription.trim() || null,
        image_prompt: imagePrompt.trim() || null,
        negative_prompt: negativePrompt.trim() || null,
        camera_notes: cameraNotes.trim() || null,
        duration_seconds:
          durationNumber !== null && Number.isFinite(durationNumber) && durationNumber > 0
            ? Math.round(durationNumber)
            : null,
      })
      toast({ tone: 'success', title: `Cena ${scene.position} salva` })
      onChanged()
    } catch (saveError) {
      toast({ tone: 'error', title: 'Não foi possível salvar a cena', description: getErrorMessage(saveError) })
    } finally {
      setSaving(false)
    }
  }

  const handleCopyPrompt = async () => {
    if (!imagePrompt.trim()) {
      toast({ tone: 'info', title: 'Esta cena ainda não possui prompt de imagem' })
      return
    }
    try {
      await navigator.clipboard.writeText(imagePrompt)
      toast({ tone: 'success', title: `Prompt da cena ${scene.position} copiado` })
    } catch {
      toast({ tone: 'error', title: 'Não foi possível copiar para a área de transferência' })
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-brand-400/25 bg-brand-500/10 font-display text-sm font-semibold text-brand-200">
            {scene.position}
          </div>
          <div>
            <p className="text-sm font-semibold text-ink">Cena {scene.position}</p>
            <p className="text-[11px] text-faint">
              {scene.script_title ?? 'Roteiro'} · ordem {scene.position}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="icon" onClick={() => onMove(-1)} disabled={busy || isFirst} aria-label="Mover cena para cima" title="Mover para cima">
            <ArrowUp className="h-4 w-4" aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => onMove(1)} disabled={busy || isLast} aria-label="Mover cena para baixo" title="Mover para baixo">
            <ArrowDown className="h-4 w-4" aria-hidden />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleCopyPrompt()}>
            <Copy className="h-3.5 w-3.5" aria-hidden />
            Copiar prompt
          </Button>
          <Button variant="ghost" size="icon" onClick={onDelete} disabled={busy} className="text-faint hover:bg-danger/10 hover:text-danger" aria-label={`Remover cena ${scene.position}`}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
          <Button size="sm" onClick={() => void handleSave()} loading={saving} disabled={busy}>
            {!saving ? <Save className="h-3.5 w-3.5" aria-hidden /> : null}
            Salvar cena
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-3">
          <Field label="Narração / áudio (trecho exato do roteiro)" htmlFor={`scene-narr-${scene.id}`}>
            <Textarea
              id={`scene-narr-${scene.id}`}
              value={narration}
              onChange={(event) => setNarration(event.target.value)}
              className="min-h-28 font-sans text-[13px] leading-relaxed"
              placeholder="Trecho exato da narração falada nesta cena…"
            />
          </Field>
          <Field label="Descrição visual" htmlFor={`scene-visual-${scene.id}`}>
            <Textarea
              id={`scene-visual-${scene.id}`}
              value={visualDescription}
              onChange={(event) => setVisualDescription(event.target.value)}
              className="min-h-20 text-[13px] leading-relaxed"
              placeholder="O que aparece na tela nesta cena…"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Notas de câmera / transição" htmlFor={`scene-camera-${scene.id}`}>
              <Input
                id={`scene-camera-${scene.id}`}
                value={cameraNotes}
                onChange={(event) => setCameraNotes(event.target.value)}
                placeholder="Ex.: zoom lento, corte seco…"
              />
            </Field>
            <Field label="Duração estimada (s)" htmlFor={`scene-duration-${scene.id}`}>
              <Input
                id={`scene-duration-${scene.id}`}
                type="number"
                min={1}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                placeholder="Ex.: 8"
              />
            </Field>
          </div>
        </div>
        <div className="space-y-3">
          <Field label="Prompt de imagem (detalhado)" htmlFor={`scene-prompt-${scene.id}`}>
            <Textarea
              id={`scene-prompt-${scene.id}`}
              value={imagePrompt}
              onChange={(event) => setImagePrompt(event.target.value)}
              className="min-h-44 font-mono text-xs leading-relaxed"
              placeholder="Prompt detalhado da cena correspondente à narração…"
            />
          </Field>
          <Field label="Prompt negativo" htmlFor={`scene-negative-${scene.id}`}>
            <Textarea
              id={`scene-negative-${scene.id}`}
              value={negativePrompt}
              onChange={(event) => setNegativePrompt(event.target.value)}
              className="min-h-16 font-mono text-xs"
              placeholder="Elementos a evitar (texto, marcas d'água…)"
            />
          </Field>
        </div>
      </div>
    </Card>
  )
}
