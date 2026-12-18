import {
  describeError,
  type Fetch,
  hasRegistryService,
  lookupRegistry,
  type RegistryEntry,
} from '@cbrl/dfe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { databaseEnvironment } from './environment.ts'
import { openSefaz, rpc, type Secrets, unitCnpj } from './session.ts'

/**
 * What the state's SEFAZ holds for the unit's CNPJ (consulta cadastro),
 * recorded on the NFC-e settings: `found` carries the registration the unit
 * should use, `not_found` means the CNPJ has no IE in the state, and
 * `unsupported` / `unavailable` keep the IE typed by hand (the state has no
 * such service, or it could not be reached, e.g. a TLS renegotiation Deno
 * does not do).
 */
export type RegistryCheck =
  | {
      readonly status: 'found'
      readonly checkedAt: string
      readonly stateRegistration: string
      readonly enabled: boolean
      readonly taxRegime: string | null
      readonly name: string
    }
  | {
      readonly status: 'not_found' | 'unsupported' | 'unavailable'
      readonly checkedAt: string
    }

export async function checkRegistry(input: {
  readonly fetch: Fetch
  readonly state: string
  readonly cnpj: string
  readonly environment: 'homologation' | 'production'
  readonly now: Date
}): Promise<RegistryCheck> {
  const checkedAt = input.now.toISOString()
  const state = input.state.toUpperCase()
  if (!hasRegistryService(state)) return { status: 'unsupported', checkedAt }
  try {
    const result = await lookupRegistry(
      { cnpj: input.cnpj },
      { state, environment: input.environment, fetch: input.fetch, timeoutMs: 15_000 },
    )
    const entry = pick(result.entries, input.cnpj)
    if (!entry) return { status: 'not_found', checkedAt }
    return {
      status: 'found',
      checkedAt,
      stateRegistration: entry.stateRegistration,
      enabled: entry.enabled,
      taxRegime: entry.taxRegime ?? null,
      name: entry.name,
    }
  } catch (error) {
    console.warn('nfce registry lookup failed', state, describeError(error))
    return { status: 'unavailable', checkedAt }
  }
}

function pick(entries: readonly RegistryEntry[], cnpj: string): RegistryEntry | undefined {
  const own = entries.filter(
    (entry) => /^\d{2,14}$/.test(entry.stateRegistration) && (!entry.cnpj || entry.cnpj === cnpj),
  )
  return own.find((entry) => entry.enabled) ?? own[0]
}

/**
 * Looks the unit's CNPJ up with its stored certificate and records the answer (`nfce_record_registry` also fills an empty IE with the
 * one found). Never throws for the lookup itself: a failure is recorded as
 * `unavailable`.
 */
export async function recordRegistry(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
): Promise<RegistryCheck> {
  const { data: unit } = await service
    .from('units')
    .select('fiscal, address')
    .eq('org_id', orgId)
    .eq('id', unitId)
    .single()
  const cnpj = String(unit?.fiscal?.taxId ?? '').replace(/\D/g, '')
  const environment = databaseEnvironment(await rpc<unknown>(service, 'fiscal_environment', {}))
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: orgId,
    p_unit_id: unitId,
  })
  const session = await openSefaz(secrets, environment, () => Promise.resolve(cnpj))
  let check: RegistryCheck
  try {
    check = await checkRegistry({
      fetch: session.fetch,
      state: String(unit?.address?.state ?? ''),
      cnpj,
      environment,
      now: new Date(),
    })
  } finally {
    session.close()
  }
  await rpc(service, 'nfce_record_registry', {
    p_org_id: orgId,
    p_unit_id: unitId,
    p_check: check,
  })
  return check
}

/**
 * Any company's registry (an NF-e customer with a CNPJ), looked up with the
 * issuing unit's own certificate; null when the unit has none. `registry_lookup_begin` checks membership, answers
 * from the cache and rate-limits misses per org; a fresh answer is cached.
 */
export async function lookupCompany(
  user: SupabaseClient,
  service: SupabaseClient,
  input: {
    readonly orgId: string
    readonly unitId: string
    readonly cnpj: string
    readonly state: string
  },
): Promise<RegistryCheck | null> {
  const cnpj = input.cnpj.replace(/\D/g, '')
  const state = input.state.toUpperCase()
  const cached = await rpc<RegistryCheck | null>(user, 'registry_lookup_begin', {
    p_org_id: input.orgId,
    p_cnpj: cnpj,
    p_state: state,
  })
  if (cached) return cached
  const secrets = await rpc<Secrets>(service, 'nfce_secrets', {
    p_org_id: input.orgId,
    p_unit_id: input.unitId,
  })
  if (!secrets.certificate || !secrets.password) return null
  const environment = databaseEnvironment(await rpc<unknown>(service, 'fiscal_environment', {}))
  const session = await openSefaz(secrets, environment, () =>
    unitCnpj(service, input.orgId, input.unitId),
  )
  let check: RegistryCheck
  try {
    check = await checkRegistry({ fetch: session.fetch, state, cnpj, environment, now: new Date() })
  } finally {
    session.close()
  }
  await rpc(service, 'registry_lookup_store', { p_cnpj: cnpj, p_state: state, p_result: check })
  return check
}
