export class HttpError extends Error {
  status: number
  details?: Record<string, unknown>

  constructor(message: string, status = 400, details?: Record<string, unknown>) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.details = details
  }
}

export const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  })
}

export function errorResponse(
  message: string,
  status = 400,
  details?: Record<string, unknown>,
): Response {
  return jsonResponse({ error: message, ...(details ? { details } : {}) }, status)
}

export function handleOptions(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders })
  }
  return null
}

export function methodNotAllowed(): Response {
  return errorResponse('Método não permitido. Use POST.', 405)
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text()
  if (text.length > 200_000) {
    throw new HttpError('Corpo da requisição muito grande.', 413)
  }
  if (!text.trim()) {
    throw new HttpError('Corpo JSON obrigatório.', 400)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new HttpError('Corpo JSON inválido.', 400)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new HttpError('O corpo da requisição deve ser um objeto JSON.', 400)
  }
  return parsed as Record<string, unknown>
}

export function sanitizeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Erro inesperado.'
}
