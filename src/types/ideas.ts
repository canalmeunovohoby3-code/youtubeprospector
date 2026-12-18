import type { Json } from './database'

export type IdeaReferenceView = {
  research_run_id: string
  research_kind: string
  video_id: string
  title: string
  url: string
  thumbnail_url: string | null
  channel_title: string
  channel_url: string | null
  subscriber_count: number | null
  view_count: number | null
  published_at: string | null
  views_per_subscriber: number | null
  performance_vs_channel_sample: number | null
  outlier: boolean
  niche: string
  subniche: string
  strengths: string[]
  attention_reason: string
}

export type IdeaReferenceAnalysisView = {
  premise: string
  concept: string
  need_emotion: string
  differential: string
  performance_hypothesis: string
  market_opportunity: string
  title_structure: string
  thumbnail_promise: string
  narrative_format: string
  audience_connection: string
  learning_without_copy: string
}

export type IdeaRecommendationChannelRefView = {
  channel_id: string
  title: string
  url: string
  thumbnail_url: string | null
  classification: string
  confidence: string
  relation_summary: string
  subscriber_count: number | null
}

export type IdeaRecommendationVideoRefView = {
  video_id: string
  title: string
  url: string
  thumbnail_url: string | null
  channel_title: string
  view_count: number | null
  subscriber_count: number | null
  relevance: string
  performance_level: string
}

export type IdeaRecommendationView = {
  recommendation_id: string
  research_run_id: string
  idea: string
  suggested_title: string
  why_it_can_work: string
  opportunity_type: string
  opportunity_signals: string[]
  channel_fit: string
  differential: string
  priority: string
  estimated_potential: {
    level: string
    justification: string
    confidence: string
  } | null
  references: {
    channels: IdeaRecommendationChannelRefView[]
    videos: IdeaRecommendationVideoRefView[]
  }
  generated_at: string | null
}

export type IdeaAnalysisView = {
  potential_score: number | null
  premise: string
  development_summary: string
  differentiation: string
  curiosity_retention: string
  score_justification: string
  strengths: string[]
  production_challenges: string[]
  audience: string
  interest: string
  suggested_titles: string[]
  approaches: string[]
  evidence: string[]
  grounded_in: string[]
  risks: string[]
  reference: IdeaReferenceView | null
  reference_analysis: IdeaReferenceAnalysisView | null
  origin: string | null
  recommendation: IdeaRecommendationView | null
  channel_profile_used: boolean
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

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function parseReference(value: unknown): IdeaReferenceView | null {
  if (!isObject(value)) return null
  const title = text(value.title)
  if (!title) return null
  return {
    research_run_id: text(value.research_run_id),
    research_kind: text(value.research_kind),
    video_id: text(value.video_id),
    title,
    url: text(value.url) || (text(value.video_id) ? `https://www.youtube.com/watch?v=${text(value.video_id)}` : ''),
    thumbnail_url: text(value.thumbnail_url) || null,
    channel_title: text(value.channel_title) || 'Canal de referência',
    channel_url: text(value.channel_url) || null,
    subscriber_count: numberOf(value.subscriber_count),
    view_count: numberOf(value.view_count),
    published_at: text(value.published_at) || null,
    views_per_subscriber: numberOf(value.views_per_subscriber),
    performance_vs_channel_sample: numberOf(value.performance_vs_channel_sample),
    outlier: value.outlier === true,
    niche: text(value.niche),
    subniche: text(value.subniche),
    strengths: list(value.strengths, 6),
    attention_reason: text(value.attention_reason),
  }
}

function parseReferenceAnalysis(value: unknown): IdeaReferenceAnalysisView | null {
  if (!isObject(value)) return null
  const result: IdeaReferenceAnalysisView = {
    premise: text(value.premise),
    concept: text(value.concept),
    need_emotion: text(value.need_emotion),
    differential: text(value.differential),
    performance_hypothesis: text(value.performance_hypothesis),
    market_opportunity: text(value.market_opportunity),
    title_structure: text(value.title_structure),
    thumbnail_promise: text(value.thumbnail_promise),
    narrative_format: text(value.narrative_format),
    audience_connection: text(value.audience_connection),
    learning_without_copy: text(value.learning_without_copy),
  }
  return Object.values(result).some(Boolean) ? result : null
}

function parseRecommendationChannels(value: unknown): IdeaRecommendationChannelRefView[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isObject)
    .map((item) => ({
      channel_id: text(item.channel_id),
      title: text(item.title),
      url: text(item.url),
      thumbnail_url: text(item.thumbnail_url) || null,
      classification: text(item.classification),
      confidence: text(item.confidence),
      relation_summary: text(item.relation_summary),
      subscriber_count: numberOf(item.subscriber_count),
    }))
    .filter((item) => item.channel_id && item.title)
    .slice(0, 8)
}

function parseRecommendationVideos(value: unknown): IdeaRecommendationVideoRefView[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isObject)
    .map((item) => ({
      video_id: text(item.video_id),
      title: text(item.title),
      url: text(item.url),
      thumbnail_url: text(item.thumbnail_url) || null,
      channel_title: text(item.channel_title) || 'Canal',
      view_count: numberOf(item.view_count),
      subscriber_count: numberOf(item.subscriber_count),
      relevance: text(item.relevance),
      performance_level: text(item.performance_level),
    }))
    .filter((item) => item.video_id && item.title)
    .slice(0, 10)
}

function parseRecommendation(value: unknown): IdeaRecommendationView | null {
  if (!isObject(value)) return null
  const suggestedTitle = text(value.suggested_title)
  const idea = text(value.idea)
  if (!suggestedTitle && !idea) return null
  const potentialRaw = isObject(value.estimated_potential) ? value.estimated_potential : null
  const referencesRaw = isObject(value.references) ? value.references : {}
  return {
    recommendation_id: text(value.recommendation_id) || text(value.id),
    research_run_id: text(value.research_run_id),
    idea,
    suggested_title: suggestedTitle,
    why_it_can_work: text(value.why_it_can_work),
    opportunity_type: text(value.opportunity_type),
    opportunity_signals: list(value.opportunity_signals, 8),
    channel_fit: text(value.channel_fit),
    differential: text(value.differential),
    priority: text(value.priority),
    estimated_potential: potentialRaw
      ? {
          level: text(potentialRaw.level),
          justification: text(potentialRaw.justification),
          confidence: text(potentialRaw.confidence),
        }
      : null,
    references: {
      channels: parseRecommendationChannels(referencesRaw.channels),
      videos: parseRecommendationVideos(referencesRaw.videos),
    },
    generated_at: text(value.generated_at) || null,
  }
}

export function parseIdeaAnalysis(value: Json | null): IdeaAnalysisView | null {
  if (!isObject(value)) return null
  const score = typeof value.potential_score === 'number' ? value.potential_score : null
  const contextSummary = isObject(value.context_summary) ? value.context_summary : {}
  const recommendation = parseRecommendation(value.recommendation)
  const analysis: IdeaAnalysisView = {
    potential_score: score,
    premise: text(value.premise),
    development_summary: text(value.development_summary),
    differentiation: text(value.differentiation),
    curiosity_retention: text(value.curiosity_retention),
    score_justification: text(value.score_justification),
    strengths: list(value.strengths, 8),
    production_challenges: list(value.production_challenges, 8),
    audience: text(value.audience),
    interest: text(value.interest),
    suggested_titles: list(value.suggested_titles),
    approaches: list(value.approaches),
    evidence: list(value.evidence),
    grounded_in: list(value.grounded_in),
    risks: list(value.risks),
    reference: parseReference(value.reference),
    reference_analysis: parseReferenceAnalysis(value.reference_analysis),
    origin: text(value.origin) || text(contextSummary.origin) || null,
    recommendation,
    channel_profile_used: contextSummary.channel_profile_used === true,
    model: text(value.model) || null,
    generated_at: text(value.generated_at) || text(value.analyzed_at) || null,
  }
  const hasContent =
    analysis.premise ||
    analysis.development_summary ||
    analysis.differentiation ||
    analysis.curiosity_retention ||
    analysis.audience ||
    analysis.interest ||
    analysis.strengths.length > 0 ||
    analysis.production_challenges.length > 0 ||
    analysis.suggested_titles.length > 0 ||
    analysis.approaches.length > 0 ||
    analysis.evidence.length > 0 ||
    analysis.reference !== null ||
    analysis.recommendation !== null
  return hasContent ? analysis : null
}
