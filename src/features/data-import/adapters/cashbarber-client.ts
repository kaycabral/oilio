import 'server-only'

import { logger } from '@cbrl/log'
import { z } from 'zod'

import { CashBarberCustomer } from '../core/cashbarber-customer'

const API_URL = 'https://api.cashbarber.com.br'
const DETAIL_CONCURRENCY = 6
const REQUEST_TIMEOUT_MS = 20_000

export type CashBarberLoginFailure =
  'invalid_credentials' | 'second_factor' | 'password_change' | 'unavailable'

export class CashBarberError extends Error {
  constructor(readonly reason: CashBarberLoginFailure) {
    super(`cashbarber: ${reason}`)
  }
}

const LoginResponse = z
  .object({
    token: z.string().optional(),
    mfa_required: z.boolean().optional(),
    mfa_enrollment_required: z.boolean().optional(),
    password_expired: z.boolean().optional(),
    password_change_required: z.boolean().optional(),
    message: z.unknown().optional(),
  })
  .loose()

async function call(path: string, init: RequestInit): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Context': 'painel',
      ...init.headers,
    },
  })
}

export async function loginCashBarber(email: string, password: string): Promise<string> {
  let response: Response
  try {
    response = await call('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
  } catch {
    throw new CashBarberError('unavailable')
  }
  const raw: unknown = await response.json().catch(() => null)
  const shape = raw && typeof raw === 'object' ? Object.keys(raw).join(',') : typeof raw
  if (!response.ok) logger.warn('cashbarber login refused', { status: response.status, shape })
  if (response.status === 401 || response.status === 422) {
    throw new CashBarberError('invalid_credentials')
  }
  if (!response.ok) throw new CashBarberError('unavailable')
  const parsed = LoginResponse.safeParse(raw)
  if (!parsed.success) throw new CashBarberError('unavailable')
  const body = parsed.data
  if (body.mfa_required === true || body.mfa_enrollment_required === true) {
    throw new CashBarberError('second_factor')
  }
  if (body.password_expired === true || body.password_change_required === true) {
    throw new CashBarberError('password_change')
  }
  if (body.token) return body.token

  const cookies = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .filter(Boolean)
  const fromCookie = cookies.map((c) => JWT.exec(c)?.[0]).find((t) => t !== undefined)
  const token = fromCookie ?? (await refreshWithCookies(cookies))
  if (!token) {
    logger.warn('cashbarber login without token', {
      status: response.status,
      shape,
      message: typeof body.message === 'string' ? body.message.slice(0, 120) : null,
      cookies: cookies.map((c) => c.split('=')[0]).join(','),
    })
    throw new CashBarberError('unavailable')
  }
  return token
}

const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/

async function refreshWithCookies(cookies: readonly string[]): Promise<string | null> {
  if (cookies.length === 0) return null
  const response = await call('/api/auth/refresh', {
    method: 'POST',
    headers: { Cookie: cookies.join('; ') },
  }).catch(() => null)
  if (!response?.ok) {
    logger.warn('cashbarber refresh refused', { status: response?.status ?? 0 })
    return null
  }
  const text = await response.text()
  return JWT.exec(text)?.[0] ?? null
}

async function getJson(token: string, path: string): Promise<unknown> {
  const response = await call(`/api/painel${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    logger.warn('cashbarber read refused', {
      status: response.status,
      path: path.replace(/\d+/g, ':id'),
    })
    throw new CashBarberError('unavailable')
  }
  return response.json()
}

function unwrap(body: unknown): unknown {
  if (body && typeof body === 'object' && !Array.isArray(body) && 'data' in body) return body.data
  return body
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length)
  let next = 0
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next
      next += 1
      const item = items[index]
      if (item !== undefined) results[index] = await fn(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export async function fetchCashBarberCustomerList(token: string): Promise<CashBarberCustomer[]> {
  return z.array(CashBarberCustomer).parse(unwrap(await getJson(token, '/clientes/list-all')))
}

export async function fetchCashBarberCustomerDetails(
  token: string,
  customers: readonly CashBarberCustomer[],
): Promise<CashBarberCustomer[]> {
  return mapWithConcurrency(customers, DETAIL_CONCURRENCY, async (item) => {
    const detail = unwrap(await getJson(token, `/clientes/${item.id}`))
    const merged = { ...item, ...(detail && typeof detail === 'object' ? detail : {}) }
    return CashBarberCustomer.parse(merged)
  })
}
