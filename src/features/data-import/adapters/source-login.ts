import 'server-only'

import { logger } from '@cbrl/log'
import { z } from 'zod'

export type SourceLoginFailure =
  'invalid_credentials' | 'second_factor' | 'password_change' | 'unavailable'

export type SourceLoginResult =
  { ok: true; session: string } | { ok: false; failure: SourceLoginFailure }

const LoginReply = z.union([
  z.object({ session: z.string().min(1) }),
  z.object({
    failure: z.enum(['invalid_credentials', 'second_factor', 'password_change', 'unavailable']),
  }),
])

const TIMEOUT_MS = 30_000

/** @remarks
 * Signs in at the source through the private import service, which answers
 * the session or why the source refused. The password only passes through.
 */
export async function loginToSource(
  source: 'cashbarber',
  email: string,
  password: string,
): Promise<SourceLoginResult> {
  const url = process.env.DATA_IMPORT_URL
  const token = process.env.DATA_IMPORT_TOKEN
  if (!url || !token) return { ok: false, failure: 'unavailable' }
  try {
    const response = await fetch(`${url}/login`, {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', 'x-oilio-import-token': token },
      body: JSON.stringify({ source, email, password }),
    })
    if (!response.ok) {
      logger.warn('data import login refused', { status: response.status })
      return { ok: false, failure: 'unavailable' }
    }
    const reply = LoginReply.parse(await response.json())
    return 'session' in reply
      ? { ok: true, session: reply.session }
      : { ok: false, failure: reply.failure }
  } catch (error) {
    logger.warn('data import login failed', {
      error: error instanceof Error ? error.name : 'unknown',
    })
    return { ok: false, failure: 'unavailable' }
  }
}
