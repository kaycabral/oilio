import {
  type IssRateLookup,
  IssRateLookup as IssRateLookupSchema,
} from '@/features/fiscal/core/nfse-iss'
import { getSupabaseBrowserClient } from '@cbrl/supabase/client'

const TIMEOUT_MS = 15_000

/** @remarks The municipality's ISS rate for a cTribNac, through the `nfse` Edge Function; `null` on any failure. */
export async function lookupIssRate(input: {
  orgId: string
  unitId: string
  cityIbgeCode: string
  nationalCode: string
}): Promise<IssRateLookup | null> {
  const client = getSupabaseBrowserClient()
  if (!client) return null
  try {
    const result: { data: unknown; error: unknown } = await client.functions.invoke<unknown>(
      'nfse',
      {
        body: {
          action: 'iss_rate',
          ...input,
          nationalCode: input.nationalCode.replace(/\D/g, ''),
        },
        timeout: TIMEOUT_MS,
      },
    )
    if (result.error || typeof result.data !== 'object' || result.data === null) return null
    const parsed = IssRateLookupSchema.safeParse(Reflect.get(result.data, 'lookup'))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
