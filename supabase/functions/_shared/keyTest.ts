export type KeyTestStatus =
  | 'ok'
  | 'invalid'
  | 'credit_exhausted'
  | 'rate_limited'
  | 'unavailable'
  | 'not_configured'

export type KeyTestResult = {
  status: KeyTestStatus
  message: string
  httpStatus?: number
  details?: Record<string, unknown>
}
