import { Clapperboard, Image as ImageIcon, Layers, Mic, RefreshCw } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadingState } from '@/components/ui/Spinner'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { listScenesWithContext, type SceneWithContext } from '@/services/supabase/scenes'

const principles = [
  { icon: Mic, label: 'Narração trecho a trecho' },
  { icon: ImageIcon, label: 'Prompt detalhado por cena' },
  { icon: Layers, label: 'Consistência visual' },
]

export function StoryboardSection() {
  const { previewMode } = useAuth()
  const { data, loading, error, reload } = useQuery<SceneWithContext[]>(
    () => (previewMode ? Promise.resolve([]) : listScenesWithContext()),
    [previewMode],
  )
  const scenes = data ?? []

  const groups = new Map<string, SceneWithContext[]>()
  for (const scene of scenes) {
    const key = `${scene.project_title ?? 'Sem projeto'} · ${scene.script_title ?? 'Roteiro'}`
    const list = groups.get(key) ?? []
    list.push(scene)
    groups.set(key, list)
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Storyboard e prompts de imagem: cada trecho da narração associado à sua cena, com prompt de
        imagem, prompt negativo, notas de câmera e duração. O agente de storyboard será conectado na
        Fase 2.
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {principles.map((principle) => {
            const Icon = principle.icon
            return (
              <span
                key={principle.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel/60 px-3 py-1.5 text-xs text-ink-soft"
              >
                <Icon className="h-3.5 w-3.5 text-brand-300" aria-hidden />
                {principle.label}
              </span>
            )
          })}
          <Badge tone="neutral">{scenes.length} cena(s)</Badge>
        </div>
        <Button
          variant="secondary"
          size="icon"
          onClick={reload}
          loading={loading}
          aria-label="Atualizar cenas"
          title="Atualizar"
        >
          {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
        </Button>
      </div>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar cenas">
          {error}
        </Alert>
      ) : loading ? (
        <LoadingState label="Carregando cenas…" />
      ) : scenes.length === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title="Nenhuma cena de storyboard ainda"
          description="Quando os roteiros forem convertidos em storyboards, cada cena aparecerá aqui com número, duração, narração, descrição visual, prompt de imagem e prompt negativo — organizada conforme os trechos exatos da narração."
          hint="Disponível na Fase 2"
        />
      ) : (
        <div className="space-y-5">
          {Array.from(groups.entries()).map(([groupTitle, groupScenes]) => (
            <Card key={groupTitle}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-5 py-4">
                <h3 className="font-display text-sm font-semibold text-ink">{groupTitle}</h3>
                <Badge tone="brand">{groupScenes.length} cena(s)</Badge>
              </div>
              <ol className="divide-y divide-line/60">
                {groupScenes.map((scene) => (
                  <li key={scene.id} className="grid gap-4 p-5 md:grid-cols-[auto_1fr]">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-400/25 bg-brand-500/10 font-display text-sm font-semibold text-brand-200">
                      {scene.position}
                    </div>
                    <div className="min-w-0 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-sm leading-relaxed text-ink">{scene.narration}</p>
                        {scene.duration_seconds != null ? (
                          <Badge tone="neutral">{scene.duration_seconds}s</Badge>
                        ) : null}
                      </div>
                      {scene.visual_description ? (
                        <p className="text-[13px] leading-relaxed text-muted">
                          {scene.visual_description}
                        </p>
                      ) : null}
                      {scene.image_prompt ? (
                        <div className="rounded-xl border border-line bg-abyss-900/60 p-3.5">
                          <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                            Prompt de imagem
                          </p>
                          <p className="mt-1.5 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-ink-soft">
                            {scene.image_prompt}
                          </p>
                        </div>
                      ) : null}
                      {scene.negative_prompt ? (
                        <p className="text-xs text-faint">
                          <span className="font-medium text-muted">Prompt negativo:</span>{' '}
                          {scene.negative_prompt}
                        </p>
                      ) : null}
                      {scene.camera_notes ? (
                        <p className="text-xs text-faint">
                          <span className="font-medium text-muted">Câmera:</span> {scene.camera_notes}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
