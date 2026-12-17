import { FileText, Hash, Image as ImageIcon, Megaphone, RefreshCw, Tags } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadingState } from '@/components/ui/Spinner'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { formatDate } from '@/lib/utils'
import { listScripts, type ScriptWithProject } from '@/services/supabase/scripts'
import type { Json } from '@/types/database'

type SeoPackage = {
  title_variants: string[]
  thumbnail_prompts: string[]
  description: string | null
  keywords: string[]
  tags: string[]
  hashtags: string[]
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
}

function parseSeo(seo: Json | null): SeoPackage {
  if (!seo || typeof seo !== 'object' || Array.isArray(seo)) {
    return {
      title_variants: [],
      thumbnail_prompts: [],
      description: null,
      keywords: [],
      tags: [],
      hashtags: [],
    }
  }
  const raw = seo as Record<string, unknown>
  return {
    title_variants: toStringArray(raw.title_variants),
    thumbnail_prompts: toStringArray(raw.thumbnail_prompts ?? raw.thumbnail_prompt),
    description: typeof raw.description === 'string' && raw.description.trim() ? raw.description : null,
    keywords: toStringArray(raw.keywords),
    tags: toStringArray(raw.tags),
    hashtags: toStringArray(raw.hashtags),
  }
}

function hasContent(seo: SeoPackage): boolean {
  return (
    seo.title_variants.length > 0 ||
    seo.thumbnail_prompts.length > 0 ||
    Boolean(seo.description) ||
    seo.keywords.length > 0 ||
    seo.tags.length > 0 ||
    seo.hashtags.length > 0
  )
}

const features = [
  { icon: ImageIcon, label: 'Prompts de thumbnail' },
  { icon: FileText, label: 'Descrição do vídeo' },
  { icon: Tags, label: 'Palavras-chave e tags' },
  { icon: Hash, label: 'Hashtags' },
]

export function PublicationSection() {
  const { previewMode } = useAuth()
  const { data, loading, error, reload } = useQuery<ScriptWithProject[]>(
    () => (previewMode ? Promise.resolve([]) : listScripts()),
    [previewMode],
  )

  const packages = (data ?? [])
    .map((script) => ({ script, seo: parseSeo(script.seo) }))
    .filter((item) => hasContent(item.seo))

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Pacote de publicação do vídeo: prompts de thumbnail, descrição, palavras-chave, tags e
        hashtags. Esses materiais serão gerados pelo agente de títulos/SEO na Fase 2; abaixo
        aparecem apenas os que já existirem no banco.
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {features.map((feature) => {
            const Icon = feature.icon
            return (
              <span
                key={feature.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel/60 px-3 py-1.5 text-xs text-ink-soft"
              >
                <Icon className="h-3.5 w-3.5 text-brand-300" aria-hidden />
                {feature.label}
              </span>
            )
          })}
        </div>
        <Button
          variant="secondary"
          size="icon"
          onClick={reload}
          loading={loading}
          aria-label="Atualizar pacotes de publicação"
          title="Atualizar"
        >
          {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
        </Button>
      </div>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar pacotes de publicação">
          {error}
        </Alert>
      ) : loading ? (
        <LoadingState label="Carregando pacotes de publicação…" />
      ) : packages.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Nenhum pacote de publicação gerado"
          description="Quando os roteiros forem convertidos em materiais de publicação, cada vídeo exibirá aqui seus prompts de thumbnail, descrição, palavras-chave, tags e hashtags — associados ao projeto e à versão do roteiro."
          hint="Disponível na Fase 2"
        />
      ) : (
        <div className="space-y-4">
          {packages.map(({ script, seo }) => (
            <Card key={script.id} className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-4">
                <div className="min-w-0">
                  <h3 className="truncate font-display text-[15px] font-semibold text-ink">
                    {script.project?.title ?? script.title ?? 'Projeto'}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    {script.title ?? `Roteiro v${script.version}`} · versão {script.version} ·{' '}
                    {formatDate(script.created_at)}
                  </p>
                </div>
                <Badge tone="brand">Pacote de publicação</Badge>
              </div>

              <div className="mt-4 grid gap-5 md:grid-cols-2">
                {seo.title_variants.length > 0 ? (
                  <div className="md:col-span-2">
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                      Títulos
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {seo.title_variants.map((title) => (
                        <li key={title} className="text-[13px] leading-relaxed text-ink-soft">
                          {title}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {seo.thumbnail_prompts.length > 0 ? (
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                      Prompts de thumbnail
                    </p>
                    <div className="mt-2 space-y-2">
                      {seo.thumbnail_prompts.map((prompt) => (
                        <p
                          key={prompt}
                          className="rounded-xl border border-line bg-abyss-900/60 p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-ink-soft"
                        >
                          {prompt}
                        </p>
                      ))}
                    </div>
                  </div>
                ) : null}

                {seo.description ? (
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                      Descrição do vídeo
                    </p>
                    <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-wrap text-ink-soft">
                      {seo.description}
                    </p>
                  </div>
                ) : null}

                {seo.keywords.length > 0 || seo.tags.length > 0 ? (
                  <div className="space-y-3">
                    {seo.keywords.length > 0 ? (
                      <div>
                        <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                          Palavras-chave
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {seo.keywords.map((keyword) => (
                            <Badge key={keyword} tone="neutral">
                              {keyword}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {seo.tags.length > 0 ? (
                      <div>
                        <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                          Tags
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {seo.tags.map((tag) => (
                            <Badge key={tag} tone="neutral">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {seo.hashtags.length > 0 ? (
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-brand-400 uppercase">
                      Hashtags
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {seo.hashtags.map((hashtag) => (
                        <Badge key={hashtag} tone="brand">
                          {hashtag.startsWith('#') ? hashtag : `#${hashtag}`}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
