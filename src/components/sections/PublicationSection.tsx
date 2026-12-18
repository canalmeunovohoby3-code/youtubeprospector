import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Copy,
  Download,
  Megaphone,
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
import { LoadingState } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/useToast'
import { useAuth } from '@/hooks/useAuth'
import { useQuery } from '@/hooks/useQuery'
import { formatDate, getErrorMessage } from '@/lib/utils'
import { generatePublication } from '@/services/integrations/contentStudio'
import { clearProjects, updateScript } from '@/services/supabase/projects'
import { listScripts, type ScriptWithProject } from '@/services/supabase/scripts'
import type { Json } from '@/types/database'

type ThumbnailConcept = {
  concept: string
  rationale: string
  prompt: string
  negative_prompt: string
}

type SeoPackage = {
  title_variants: string[]
  description: string
  cta: string
  keywords: string[]
  tags: string[]
  hashtags: string[]
  thumbnail_concepts: ThumbnailConcept[]
}

const EMPTY_SEO: SeoPackage = {
  title_variants: [],
  description: '',
  cta: '',
  keywords: [],
  tags: [],
  hashtags: [],
  thumbnail_concepts: [],
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
}

function parseSeo(seo: Json | null): SeoPackage {
  if (!seo || typeof seo !== 'object' || Array.isArray(seo)) return EMPTY_SEO
  const raw = seo as Record<string, unknown>
  const conceptsRaw = Array.isArray(raw.thumbnail_concepts)
    ? raw.thumbnail_concepts
        .filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null && !Array.isArray(item),
        )
        .map((item) => ({
          concept: typeof item.concept === 'string' ? item.concept : '',
          rationale: typeof item.rationale === 'string' ? item.rationale : '',
          prompt: typeof item.prompt === 'string' ? item.prompt : '',
          negative_prompt: typeof item.negative_prompt === 'string' ? item.negative_prompt : '',
        }))
        .filter((item) => item.concept || item.prompt)
    : []
  const promptFallback = toStringArray(raw.thumbnail_prompts).map((prompt) => ({
    concept: 'Thumbnail',
    rationale: '',
    prompt,
    negative_prompt: '',
  }))
  return {
    title_variants: toStringArray(raw.title_variants),
    description: typeof raw.description === 'string' ? raw.description : '',
    cta: typeof raw.cta === 'string' ? raw.cta : '',
    keywords: toStringArray(raw.keywords),
    tags: toStringArray(raw.tags),
    hashtags: toStringArray(raw.hashtags),
    thumbnail_concepts: conceptsRaw.length > 0 ? conceptsRaw : promptFallback,
  }
}

function hasSeoContent(seo: SeoPackage): boolean {
  return (
    seo.title_variants.length > 0 ||
    seo.description.length > 0 ||
    seo.cta.length > 0 ||
    seo.keywords.length > 0 ||
    seo.tags.length > 0 ||
    seo.hashtags.length > 0 ||
    seo.thumbnail_concepts.length > 0
  )
}

function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function PublicationSection() {
  const { previewMode } = useAuth()
  const toast = useToast()
  const { data, loading, error, reload } = useQuery<ScriptWithProject[]>(
    () => (previewMode ? Promise.resolve([]) : listScripts()),
    [previewMode],
  )
  const scripts = data ?? []

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [titlesText, setTitlesText] = useState('')
  const [description, setDescription] = useState('')
  const [cta, setCta] = useState('')
  const [keywordsText, setKeywordsText] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [hashtagsText, setHashtagsText] = useState('')
  const [concepts, setConcepts] = useState<ThumbnailConcept[]>([])
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (!selectedId && scripts.length > 0) {
      const withPackage = scripts.find((script) => hasSeoContent(parseSeo(script.seo)))
      setSelectedId((withPackage ?? scripts[0]).id)
    }
  }, [scripts, selectedId])

  const selectedScript = scripts.find((script) => script.id === selectedId) ?? scripts[0] ?? null

  useEffect(() => {
    if (!selectedScript) return
    const seo = parseSeo(selectedScript.seo)
    setTitlesText(seo.title_variants.join('\n'))
    setDescription(seo.description)
    setCta(seo.cta)
    setKeywordsText(seo.keywords.join(', '))
    setTagsText(seo.tags.join(', '))
    setHashtagsText(seo.hashtags.join(', '))
    setConcepts(seo.thumbnail_concepts)
  }, [selectedScript?.id, selectedScript?.updated_at])

  const buildSeo = (): SeoPackage => ({
    title_variants: titlesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    description: description.trim(),
    cta: cta.trim(),
    keywords: splitList(keywordsText),
    tags: splitList(tagsText),
    hashtags: hashtagsText
      .split(/[,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (item.startsWith('#') ? item : `#${item}`)),
    thumbnail_concepts: concepts
      .map((item) => ({
        concept: item.concept.trim(),
        rationale: item.rationale.trim(),
        prompt: item.prompt.trim(),
        negative_prompt: item.negative_prompt.trim(),
      }))
      .filter((item) => item.concept || item.prompt),
  })

  const buildExportText = (pkg: SeoPackage, script: ScriptWithProject): string => {
    const lines: string[] = []
    lines.push(`# Pacote de publicação — ${script.title ?? script.project?.title ?? 'Vídeo'}`)
    lines.push('')
    lines.push(`- Projeto: ${script.project?.title ?? '—'}`)
    lines.push(`- Canal: ${script.channel_title ?? '—'}`)
    lines.push('')
    if (pkg.title_variants.length > 0) {
      lines.push('## Títulos estratégicos')
      pkg.title_variants.forEach((title, index) => lines.push(`${index + 1}. ${title}`))
      lines.push('')
    }
    if (pkg.description) {
      lines.push('## Descrição')
      lines.push(pkg.description)
      lines.push('')
    }
    if (pkg.cta) {
      lines.push('## Chamada para ação')
      lines.push(pkg.cta)
      lines.push('')
    }
    if (pkg.keywords.length > 0) lines.push(`## Palavras-chave\n${pkg.keywords.join(', ')}\n`)
    if (pkg.tags.length > 0) lines.push(`## Tags\n${pkg.tags.join(', ')}\n`)
    if (pkg.hashtags.length > 0) lines.push(`## Hashtags\n${pkg.hashtags.join(' ')}\n`)
    if (pkg.thumbnail_concepts.length > 0) {
      lines.push('## Conceitos e prompts de thumbnail')
      pkg.thumbnail_concepts.forEach((concept, index) => {
        lines.push(`### ${index + 1}. ${concept.concept || 'Thumbnail'}`)
        if (concept.rationale) lines.push(`Relação com título/promessa: ${concept.rationale}`)
        if (concept.prompt) lines.push(`Prompt:\n${concept.prompt}`)
        if (concept.negative_prompt) lines.push(`Prompt negativo: ${concept.negative_prompt}`)
        lines.push('')
      })
    }
    return lines.join('\n')
  }

  const handleGenerate = async () => {
    if (!selectedScript) return
    setGenerating(true)
    setActionError(null)
    try {
      await generatePublication(selectedScript.id)
      toast({ tone: 'success', title: 'Pacote de publicação gerado' })
      reload()
    } catch (generateError) {
      setActionError(getErrorMessage(generateError))
    } finally {
      setGenerating(false)
    }
  }

  const handleSave = async () => {
    if (!selectedScript) return
    setSaving(true)
    setActionError(null)
    try {
      const existingSeo =
        selectedScript.seo &&
        typeof selectedScript.seo === 'object' &&
        !Array.isArray(selectedScript.seo)
          ? (selectedScript.seo as Record<string, unknown>)
          : {}
      const pkg = buildSeo()
      const nextSeo = {
        ...existingSeo,
        ...pkg,
        thumbnail_prompts: pkg.thumbnail_concepts.map((item) => item.prompt).filter(Boolean),
        edited_at: new Date().toISOString(),
      } as unknown as Json
      await updateScript(selectedScript.id, { seo: nextSeo })
      toast({ tone: 'success', title: 'Pacote de publicação salvo' })
      reload()
    } catch (saveError) {
      setActionError(getErrorMessage(saveError))
    } finally {
      setSaving(false)
    }
  }

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast({ tone: 'success', title: `${label} copiado(s)` })
    } catch {
      toast({ tone: 'error', title: 'Não foi possível copiar para a área de transferência' })
    }
  }

  const handleExport = () => {
    if (!selectedScript) return
    const pkg = buildSeo()
    const blob = new Blob([buildExportText(pkg, selectedScript)], {
      type: 'text/markdown;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `publicacao-${selectedScript.id.slice(0, 8)}.md`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const currentSeo = parseSeo(selectedScript?.seo ?? null)
  const currentHasPackage = hasSeoContent(currentSeo)

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Materiais prontos para publicação manual: títulos, descrição, CTA, palavras-chave, tags,
        hashtags e conceitos/prompts de thumbnail alinhados entre si. Nada é publicado
        automaticamente no YouTube.
      </Alert>

      {error ? (
        <Alert tone="danger" title="Erro ao carregar roteiros">
          {error}
        </Alert>
      ) : null}

      {loading ? (
        <LoadingState label="Carregando materiais de publicação…" />
      ) : scripts.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Nenhum roteiro disponível"
          description="O pacote de publicação é gerado a partir de um roteiro. Crie um projeto e gere o roteiro no Estúdio de Roteiros."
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
                <CardTitle>Pacote de publicação</CardTitle>
                <CardDescription>
                  Escolha o projeto/roteiro. {scripts.filter((s) => hasSeoContent(parseSeo(s.seo))).length}{' '}
                  de {scripts.length} roteiro(s) já possuem pacote gerado.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <ClearModuleButton
                  label="Limpar produção"
                  dialogTitle="Limpar projetos e roteiros da produção?"
                  dialogDescription="Todos os projetos de vídeo serão apagados permanentemente, junto com roteiros, cenas, publicações e storyboards vinculados. Ideias do Laboratório, pesquisas e canais são preservados. Esta ação não pode ser desfeita."
                  confirmLabel="Apagar produção"
                  disabled={previewMode || loading || scripts.length === 0}
                  disabledTitle={previewMode ? 'Disponível com sessão autenticada' : 'Nenhum roteiro para limpar'}
                  successTitle="Produção limpa"
                  onClear={async () => {
                    await clearProjects()
                    setSelectedId(null)
                    reload()
                  }}
                />
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={reload}
                  loading={loading}
                  aria-label="Atualizar roteiros"
                  title="Atualizar"
                >
                  {!loading ? <RefreshCw className="h-4 w-4" aria-hidden /> : null}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="Projeto / roteiro / canal" htmlFor="publication-script">
                <Select
                  id="publication-script"
                  value={selectedScript?.id ?? ''}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {scripts.map((script) => (
                    <option key={script.id} value={script.id}>
                      {script.project?.title ?? 'Projeto'} · v{script.version} ·{' '}
                      {script.channel_title ?? 'sem canal'}
                      {hasSeoContent(parseSeo(script.seo)) ? ' ✓' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button onClick={() => void handleGenerate()} loading={generating} disabled={previewMode}>
                {!generating ? <Sparkles className="h-4 w-4" aria-hidden /> : null}
                {currentHasPackage ? 'Regerar pacote com IA' : 'Gerar pacote com IA'}
              </Button>
            </CardContent>
          </Card>

          {actionError ? (
            <Alert tone="danger" title="Ação não concluída">
              {actionError}
            </Alert>
          ) : null}

          {selectedScript && !currentHasPackage ? (
            <EmptyState
              icon={Megaphone}
              title="Nenhum pacote gerado para este roteiro"
              description="Clique em “Gerar pacote com IA” para criar títulos estratégicos, descrição, palavras-chave, tags, hashtags, CTA e conceitos/prompts de thumbnail fundamentados no roteiro real."
            />
          ) : null}

          {selectedScript ? (
            <Card>
              <CardHeader>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{selectedScript.title ?? selectedScript.project?.title}</CardTitle>
                    <Badge tone="brand">v{selectedScript.version}</Badge>
                  </div>
                  <CardDescription>
                    {selectedScript.project?.title ?? 'Projeto removido'}
                    {selectedScript.channel_title ? ` · ${selectedScript.channel_title}` : ''}
                    {selectedScript.seo &&
                    typeof selectedScript.seo === 'object' &&
                    !Array.isArray(selectedScript.seo) &&
                    typeof (selectedScript.seo as Record<string, unknown>).edited_at === 'string'
                      ? ` · editado em ${formatDate(
                          String((selectedScript.seo as Record<string, unknown>).edited_at),
                        )}`
                      : ''}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCopyText(buildExportText(buildSeo(), selectedScript), 'Pacote')}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden />
                    Copiar tudo
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleExport}>
                    <Download className="h-3.5 w-3.5" aria-hidden />
                    Exportar .md
                  </Button>
                  <Button size="sm" onClick={() => void handleSave()} loading={saving} disabled={previewMode}>
                    {!saving ? <Save className="h-3.5 w-3.5" aria-hidden /> : null}
                    Salvar
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <Field
                    label="Títulos estratégicos"
                    htmlFor="pub-titles"
                    hint="um por linha"
                  >
                    <Textarea
                      id="pub-titles"
                      value={titlesText}
                      onChange={(event) => setTitlesText(event.target.value)}
                      className="min-h-36 font-sans text-[13px]"
                      placeholder="Um título por linha…"
                    />
                  </Field>
                  <div className="space-y-4">
                    <Field label="Chamada para ação (CTA)" htmlFor="pub-cta">
                      <Input
                        id="pub-cta"
                        value={cta}
                        onChange={(event) => setCta(event.target.value)}
                        placeholder="Ex.: Inscreva-se no canal e baixe a planilha…"
                      />
                    </Field>
                    <Field label="Descrição do vídeo" htmlFor="pub-description">
                      <Textarea
                        id="pub-description"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        className="min-h-28 font-sans text-[13px]"
                        placeholder="Descrição completa pronta para publicação…"
                      />
                    </Field>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <Field label="Palavras-chave" htmlFor="pub-keywords" hint="separadas por vírgula">
                    <Textarea
                      id="pub-keywords"
                      value={keywordsText}
                      onChange={(event) => setKeywordsText(event.target.value)}
                      className="min-h-20 text-[13px]"
                    />
                  </Field>
                  <Field label="Tags" htmlFor="pub-tags" hint="separadas por vírgula">
                    <Textarea
                      id="pub-tags"
                      value={tagsText}
                      onChange={(event) => setTagsText(event.target.value)}
                      className="min-h-20 text-[13px]"
                    />
                  </Field>
                  <Field label="Hashtags" htmlFor="pub-hashtags" hint="separadas por espaço/vírgula">
                    <Textarea
                      id="pub-hashtags"
                      value={hashtagsText}
                      onChange={(event) => setHashtagsText(event.target.value)}
                      className="min-h-20 text-[13px]"
                    />
                  </Field>
                </div>

                <div className="border-t border-line/70 pt-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-semibold text-ink">
                        Conceitos e prompts de thumbnail
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        Cada conceito relaciona a thumbnail ao título e à promessa do vídeo.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          void handleCopyText(
                            concepts.map((item, index) => `${index + 1}. ${item.concept}\n${item.prompt}`).join('\n\n'),
                            'Prompts de thumbnail',
                          )
                        }
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                        Copiar prompts
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setConcepts((previous) => [
                            ...previous,
                            { concept: '', rationale: '', prompt: '', negative_prompt: '' },
                          ])
                        }
                        disabled={previewMode}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden />
                        Adicionar conceito
                      </Button>
                    </div>
                  </div>

                  {concepts.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-muted">
                      Nenhum conceito de thumbnail ainda. Gere com IA ou adicione manualmente.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {concepts.map((concept, index) => (
                        <div
                          key={index}
                          className="rounded-xl border border-line bg-abyss-900/40 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-medium text-ink-soft">Conceito {index + 1}</p>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  void handleCopyText(
                                    `${concept.concept}\n${concept.prompt}`,
                                    `Prompt ${index + 1}`,
                                  )
                                }
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden />
                                Copiar prompt
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  setConcepts((previous) =>
                                    previous.filter((_, itemIndex) => itemIndex !== index),
                                  )
                                }
                                disabled={previewMode}
                                className="text-faint hover:bg-danger/10 hover:text-danger"
                                aria-label={`Remover conceito ${index + 1}`}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </Button>
                            </div>
                          </div>
                          <div className="mt-3 grid gap-3 md:grid-cols-2">
                            <Field label="Conceito" htmlFor={`pub-concept-${index}`}>
                              <Input
                                id={`pub-concept-${index}`}
                                value={concept.concept}
                                onChange={(event) =>
                                  setConcepts((previous) =>
                                    previous.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, concept: event.target.value }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </Field>
                            <Field
                              label="Relação com título e promessa"
                              htmlFor={`pub-rationale-${index}`}
                            >
                              <Input
                                id={`pub-rationale-${index}`}
                                value={concept.rationale}
                                onChange={(event) =>
                                  setConcepts((previous) =>
                                    previous.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, rationale: event.target.value }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </Field>
                            <Field
                              label="Prompt de imagem (detalhado)"
                              htmlFor={`pub-prompt-${index}`}
                              className="md:col-span-2"
                            >
                              <Textarea
                                id={`pub-prompt-${index}`}
                                value={concept.prompt}
                                onChange={(event) =>
                                  setConcepts((previous) =>
                                    previous.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, prompt: event.target.value }
                                        : item,
                                    ),
                                  )
                                }
                                className="min-h-20 font-mono text-xs"
                              />
                            </Field>
                            <Field
                              label="Prompt negativo"
                              htmlFor={`pub-negative-${index}`}
                              className="md:col-span-2"
                            >
                              <Input
                                id={`pub-negative-${index}`}
                                value={concept.negative_prompt}
                                onChange={(event) =>
                                  setConcepts((previous) =>
                                    previous.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, negative_prompt: event.target.value }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </Field>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  )
}
