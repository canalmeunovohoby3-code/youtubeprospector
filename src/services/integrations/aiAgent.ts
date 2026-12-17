import { invokeEdgeFunction } from './edge'

export const AGENT_IDS = [
  'market-researcher',
  'channel-auditor',
  'opportunity-strategist',
  'idea-generator',
  'video-strategist',
  'script-writer',
  'title-seo-specialist',
  'thumbnail-prompt-artist',
  'storyboard-director',
  'editorial-planner',
] as const

export type AgentId = (typeof AGENT_IDS)[number]

export type RunAgentInput = {
  agent: AgentId
  input: string
  context?: unknown
  model?: string
  responseFormat?: 'text' | 'json'
}

export type RunAgentResult = {
  agent: AgentId
  agentName: string
  model: string
  content: string
  usage: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  } | null
}

export async function runAgent(input: RunAgentInput): Promise<RunAgentResult> {
  return invokeEdgeFunction<RunAgentResult>('ai-agent', input)
}
