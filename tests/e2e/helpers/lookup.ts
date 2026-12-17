import type { Page, Request } from '@playwright/test'

type LookupRequest = { kind: 'cnpj'; taxId: string } | { kind: 'postal_code'; postalCode: string }

type LookupAnswer =
  | { ok: true; data: unknown }
  | { ok: false; error: 'invalid' | 'not_found' | 'upstream' | 'rate_limited' }

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
}

export const PAULISTA_ADDRESS = {
  postalCode: '01310100',
  state: 'SP',
  city: 'São Paulo',
  neighborhood: 'Bela Vista',
  street: 'Avenida Paulista',
}

function lookupRequest(request: Request): LookupRequest | null {
  const body: unknown = request.postDataJSON()
  if (typeof body !== 'object' || body === null) return null
  const record: Record<string, unknown> = { ...body }
  if (record.kind === 'cnpj' && typeof record.taxId === 'string') {
    return { kind: 'cnpj', taxId: record.taxId }
  }
  if (record.kind === 'postal_code' && typeof record.postalCode === 'string') {
    return { kind: 'postal_code', postalCode: record.postalCode }
  }
  return null
}

export async function stubLookup(
  page: Page,
  answer: (request: LookupRequest) => LookupAnswer,
): Promise<void> {
  await page.route('**/functions/v1/lookup', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS })
      return
    }
    const parsed = lookupRequest(request)
    await route.fulfill({
      status: parsed ? 200 : 400,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(parsed ? answer(parsed) : { ok: false, error: 'bad_request' }),
    })
  })
}

export async function stubPaulistaPostalCode(page: Page): Promise<void> {
  await stubLookup(page, (request) =>
    request.kind === 'postal_code'
      ? { ok: true, data: PAULISTA_ADDRESS }
      : { ok: false, error: 'not_found' },
  )
}

export async function stubCompany(page: Page, brasilApi: unknown): Promise<void> {
  await stubLookup(page, (request) =>
    request.kind === 'cnpj' ? { ok: true, data: brasilApi } : { ok: false, error: 'not_found' },
  )
}
