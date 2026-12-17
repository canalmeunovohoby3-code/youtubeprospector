import { invokeEdgeFunction } from './edge'

export type FirecrawlScrapeResult = {
  success: boolean
  markdown?: string
  metadata?: Record<string, unknown>
  keyIndex?: number
}

export type FirecrawlSearchResult = {
  success: boolean
  data?: unknown
  keyIndex?: number
}

export async function firecrawlScrape(
  url: string,
  options?: { formats?: string[]; onlyMainContent?: boolean },
): Promise<FirecrawlScrapeResult> {
  return invokeEdgeFunction<FirecrawlScrapeResult>('firecrawl-proxy', {
    action: 'scrape',
    url,
    options,
  })
}

export async function firecrawlSearch(query: string, limit = 5): Promise<FirecrawlSearchResult> {
  return invokeEdgeFunction<FirecrawlSearchResult>('firecrawl-proxy', {
    action: 'search',
    query,
    limit,
  })
}
