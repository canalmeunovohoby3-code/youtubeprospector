import type { Json } from './database'

export type IdeaAnalysisView = {
  potential_score: number | null
  differentiation: string
  audience: string
  interest: string
  suggested_titles: string[]
  approaches: string[]
  evidence: string[]
  grounded_in: string[]
  risks: string[]
  model: string | null
  generated_at: string | null
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function list(value: unknown, limit = 10): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, limit)
}

export function parseIdeaAnalysis(value: Json | null): IdeaAnalysisView | null {
  if (!isObject(value)) return null
  const score = typeof value.potential_score === 'number' ? value.potential_score : null
  const analysis: IdeaAnalysisView = {
    potential_score: score,
    differentiation: text(value.differentiation),
    audience: text(value.audience),
    interest: text(value.interest),
    suggested_titles: list(value.suggested_titles),
    approaches: list(value.approaches),
    evidence: list(value.evidence),
    grounded_in: list(value.grounded_in),
    risks: list(value.risks),
    model: text(value.model) || null,
    generated_at: text(value.generated_at) || text(value.analyzed_at) || null,
  }
  const hasContent =
    analysis.differentiation ||
    analysis.audience ||
    analysis.interest ||
    analysis.suggested_titles.length > 0 ||
    analysis.approaches.length > 0 ||
    analysis.evidence.length > 0
  return hasContent ? analysis : null
}
