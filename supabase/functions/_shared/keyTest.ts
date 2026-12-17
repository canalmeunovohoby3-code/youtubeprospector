export type KeyTestStatus =
  | 'ok'
  | 'invalid'
  | 'credit_exhausted'
  | 'rate_limited'
  | 'unavailable'
  | 'not_configured'
  | 'configuration_error'

export type KeyTestResult = {
  status: KeyTestStatus
  message: string
  httpStatus?: number
  details?: Record<string, unknown>
}
