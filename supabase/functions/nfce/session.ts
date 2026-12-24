import {
  type Certificate,
  CertificateError,
  createFakeSefaz,
  createTestCertificate,
  type Fetch,
  loadCertificate,
} from '@cbrl/dfe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createFiscalFetch, relayConfig } from '../_shared/fiscal_fetch.ts'
import { deployedEnvironment, environmentAllowed } from './environment.ts'

export const SOFTWARE = { name: 'Oilio', version: '1.0' }
export const TECHNICAL_CONTACT = {
  cnpj: '40148980000199',
  name: 'Cabral Tecnologia',
  email: 'contato@cbrl.dev',
  phone: '9284896424',
}
const FAKE_SEFAZ = Deno.env.get('NFCE_SEFAZ_MODE') === 'fake'
const DEPLOYED_ENVIRONMENT = deployedEnvironment(Deno.env.get('FISCAL_ENVIRONMENT'))
const FAKE_OUTAGE = Deno.env.get('NFCE_SEFAZ_FAKE_OUTAGE') === 'true'
const RELAY = relayConfig((name) => Deno.env.get(name))

export type Outcome = Record<string, unknown> & { readonly ok: boolean }

export interface Secrets {
  readonly certificate: string | null
  readonly password: string | null
  readonly csc: string | null
}

export interface SefazSession {
  readonly certificate: Certificate
  readonly fetch: Fetch
  readonly close: () => void
}

export async function openSefaz(
  secrets: Secrets,
  environment: 'homologation' | 'production',
  cnpj: () => Promise<string>,
  fake: (cnpj: string) => Promise<Fetch> | Fetch = () =>
    FAKE_OUTAGE ? withoutAuthorization(createFakeSefaz()) : createScenarioSefaz(),
): Promise<SefazSession> {
  if (!environmentAllowed(environment, DEPLOYED_ENVIRONMENT)) {
    throw new CertificateError('fiscal_environment_mismatch')
  }
  if (FAKE_SEFAZ) {
    if (environment === 'production') {
      throw new CertificateError('fake_sefaz_in_production')
    }
    const fakeCnpj = await cnpj()
    return {
      certificate: await createTestCertificate({ cnpj: fakeCnpj }),
      fetch: await fake(fakeCnpj),
      close: () => {},
    }
  }
  const certificate = await loadSecretsCertificate(secrets)
  const fetch = createFiscalFetch(certificate, RELAY)
  return { certificate, fetch, close: () => fetch.close() }
}

export async function unitCnpj(
  service: SupabaseClient,
  orgId: string,
  unitId: string,
): Promise<string> {
  const { data } = await service
    .from('units')
    .select('fiscal')
    .eq('org_id', orgId)
    .eq('id', unitId)
    .single()
  return String(data?.fiscal?.taxId ?? '').replace(/\D/g, '')
}

export async function loadSecretsCertificate(secrets: Secrets): Promise<Certificate> {
  if (!secrets.certificate || !secrets.password) {
    throw new CertificateError('certificate_missing')
  }
  return await readCertificate(secrets.certificate, secrets.password)
}

export async function readCertificate(pfxBase64: string, password: string): Promise<Certificate> {
  try {
    return await loadCertificate(decodeBase64(pfxBase64), password)
  } catch {
    throw new CertificateError('certificate_invalid')
  }
}

export class RpcError extends Error {
  override name = 'RpcError'
  constructor(readonly code: string) {
    super(code)
  }
}

export async function rpc<T = unknown>(
  client: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(name, args)
  if (error) throw new RpcError(error.message)
  return data as T
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
}

/** Fake SEFAZ series whose normal emission finds SEFAZ out of reach; contingency (tpEmis 9) goes through. */
export const FAKE_OUTAGE_SERIES = 990
/** Fake SEFAZ series whose number 1 is already taken at SEFAZ (cStat 539). */
export const FAKE_TAKEN_NUMBER_SERIES = 991

const TAKEN_NUMBER = {
  code: 539,
  message: 'Rejeicao: Duplicidade de NF-e, com diferenca na Chave de Acesso',
}

function seriesOf(accessKey: string): number {
  return Number(accessKey.slice(22, 25))
}

function numberOf(accessKey: string): number {
  return Number(accessKey.slice(25, 34))
}

/**
 * The fake SEFAZ with scenarios picked by the series of the invoice, so the
 * E2E drives each one per unit on a single served function: series 990 is an
 * outage for normal emission, series 991 finds number 1 already taken. Any
 * other series is authorized.
 */
export function createScenarioSefaz(): Fetch {
  const sefaz = createFakeSefaz({
    reject: (accessKey) =>
      seriesOf(accessKey) === FAKE_TAKEN_NUMBER_SERIES && numberOf(accessKey) === 1
        ? TAKEN_NUMBER
        : undefined,
  })
  const outage = withoutAuthorization(sefaz)
  return (url, init) => {
    const accessKey = /Id="NFe(\d{44})"/.exec(String(init.body ?? ''))?.[1]
    const normalEmission = accessKey !== undefined && accessKey[34] === '1'
    return normalEmission && seriesOf(accessKey) === FAKE_OUTAGE_SERIES
      ? outage(url, init)
      : sefaz(url, init)
  }
}

/** The fake SEFAZ with authorization out of reach, to try offline contingency locally. */
export function withoutAuthorization(fetch: Fetch): Fetch {
  return (url, init) => {
    const action = new Headers(init.headers).get('content-type') ?? ''
    if (action.includes('NFeAutorizacao4')) {
      return Promise.reject(new TypeError('error sending request: fake outage'))
    }
    return fetch(url, init)
  }
}
