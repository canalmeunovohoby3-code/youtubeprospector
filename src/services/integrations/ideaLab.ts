import type { ContentIdea } from '@/types/domain'
import { invokeEdgeFunction } from './edge'

export async function generateIdeas(input: {
  topic?: string
  channel_id?: string | null
  limit?: number
}): Promise<{ ideas: ContentIdea[]; model: string }> {
  const body: Record<string, unknown> = { action: 'generate' }
  if (input.topic) body.topic = input.topic
  if (input.channel_id) body.channel_id = input.channel_id
  if (typeof input.limit === 'number') body.limit = input.limit
  return invokeEdgeFunction<{ ideas: ContentIdea[]; model: string }>('idea-lab', body)
}

export async function analyzeIdea(ideaId: string): Promise<{ idea: ContentIdea; model: string }> {
  return invokeEdgeFunction<{ idea: ContentIdea; model: string }>('idea-lab', {
    action: 'analyze',
    idea_id: ideaId,
  })
}

export async function generateIdeaFromReference(input: {
  research_run_id: string
  video_id: string
  channel_id?: string | null
}): Promise<{ idea: ContentIdea; model: string }> {
  const body: Record<string, unknown> = {
    action: 'from_reference',
    research_run_id: input.research_run_id,
    video_id: input.video_id,
  }
  if (input.channel_id) body.channel_id = input.channel_id
  return invokeEdgeFunction<{ idea: ContentIdea; model: string }>('idea-lab', body)
}

export async function generateIdeaFromRecommendation(input: {
  research_run_id: string
  recommendation_id: string
  channel_id?: string | null
}): Promise<{ idea: ContentIdea; model: string }> {
  const body: Record<string, unknown> = {
    action: 'from_recommendation',
    research_run_id: input.research_run_id,
    recommendation_id: input.recommendation_id,
  }
  if (input.channel_id) body.channel_id = input.channel_id
  return invokeEdgeFunction<{ idea: ContentIdea; model: string }>('idea-lab', body)
}
