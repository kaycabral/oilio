import {
  BrasilApiCnpjResponse,
  type CompanyLookup,
  normalizeCompanyLookup,
} from '@/shared/company/company-lookup'
import { getSupabaseBrowserClient } from '@cbrl/supabase/client'
import { z } from 'zod'

export type PostalCodeLookup = {
  postalCode: string
  state: string
  city: string
  neighborhood: string
  street: string
}

export type Lookup<T> = { ok: true; data: T } | { ok: false; error: string | null }

const PostalCodeLookup = z.object({
  postalCode: z.string(),
  state: z.string(),
  city: z.string(),
  neighborhood: z.string(),
  street: z.string(),
})

const Answer = z.union([
  z.object({ ok: z.literal(true), data: z.unknown() }),
  z.object({
    ok: z.literal(false),
    error: z.enum(['invalid', 'not_found', 'upstream', 'rate_limited']),
  }),
])

const RATE_LIMITED = 'Muitas consultas seguidas. Aguarde um minuto e tente de novo.'

const COMPANY_ERRORS = {
  invalid: 'CNPJ inválido.',
  not_found: 'CNPJ não encontrado.',
  upstream: 'Falha na consulta do CNPJ.',
  rate_limited: RATE_LIMITED,
} as const

const POSTAL_CODE_ERRORS = {
  invalid: 'CEP inválido.',
  not_found: 'CEP não encontrado.',
  upstream: 'Falha na consulta do endereço.',
  rate_limited: RATE_LIMITED,
} as const

async function invoke(body: Record<string, string>) {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error('Supabase is not configured')
  const result: { data: unknown; error: unknown } = await client.functions.invoke<unknown>(
    'lookup',
    { body },
  )
  if (result.error) throw new Error('Lookup function failed')
  return Answer.parse(result.data)
}

/** @remarks
 * Company data from the Receita for a CNPJ, through the `lookup` Edge
 * Function. `error` is `null` when the lookup could not run at all (network,
 * session): callers show their own fallback message.
 */
export async function lookupCompany(taxId: string): Promise<Lookup<CompanyLookup>> {
  const digits = taxId.replace(/\D/g, '')
  try {
    const answer = await invoke({ kind: 'cnpj', taxId: digits })
    if (!answer.ok) return { ok: false, error: COMPANY_ERRORS[answer.error] }
    return {
      ok: true,
      data: normalizeCompanyLookup(BrasilApiCnpjResponse.parse(answer.data), digits),
    }
  } catch {
    return { ok: false, error: null }
  }
}

/** @remarks The address of a CEP through the `lookup` Edge Function; `error` as in {@link lookupCompany}. */
export async function lookupPostalCode(postalCode: string): Promise<Lookup<PostalCodeLookup>> {
  try {
    const answer = await invoke({ kind: 'postal_code', postalCode })
    if (!answer.ok) return { ok: false, error: POSTAL_CODE_ERRORS[answer.error] }
    return { ok: true, data: PostalCodeLookup.parse(answer.data) }
  } catch {
    return { ok: false, error: null }
  }
}
