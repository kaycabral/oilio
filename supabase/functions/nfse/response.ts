export type Outcome = Record<string, unknown> & { readonly ok: boolean }

type Log = (...data: unknown[]) => void

/**
 * The function's JSON answer. Every failure is logged by its error code and
 * HTTP status only (never the body: it may carry the CNPJ, XML or a SEFAZ
 * message), so a failure in production can be told apart from the logs.
 */
export function respond(body: Outcome, status = 200, log: Log = console.warn): Response {
  if (!body.ok || status >= 400) {
    log('nfse responded', status, typeof body.error === 'string' ? body.error : 'unknown')
  }
  return Response.json(body, { status })
}
