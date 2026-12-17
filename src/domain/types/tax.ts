import { z } from 'zod'
import { IeIndicator } from './nfe'

export const TaxIdentity = z.union([
  z.object({
    kind: z.literal('individual'),
    taxId: z.string(),
    ieIndicator: IeIndicator.optional(),
    stateRegistration: z.string().nullable().optional(),
  }),
  z.object({
    kind: z.literal('company'),
    taxId: z.string(),
    legalName: z.string(),
    tradeName: z.string().nullable().optional(),
    ieIndicator: IeIndicator.optional(),
    stateRegistration: z.string().nullable().optional(),
  }),
])
export type TaxIdentity = z.infer<typeof TaxIdentity>

export function isCompany(t: TaxIdentity): t is Extract<TaxIdentity, { kind: 'company' }> {
  return t.kind === 'company'
}

export function normalizeTaxId(raw: string): string {
  return raw.replace(/\D/g, '')
}

export const TaxRegime = z.literal(['mei', 'simples_nacional', 'other'])
export type TaxRegime = z.infer<typeof TaxRegime>

export function deriveTaxRegime(optsForSimples: boolean, optsForMei: boolean): TaxRegime {
  if (optsForMei) return 'mei'
  if (optsForSimples) return 'simples_nacional'
  return 'other'
}

export const CompanySize = z.literal(['micro', 'small', 'other'])
export type CompanySize = z.infer<typeof CompanySize>

export function deriveCompanySize(codigoPorte: number): CompanySize {
  if (codigoPorte === 1) return 'micro'
  if (codigoPorte === 3) return 'small'
  return 'other'
}

export const CnaeActivity = z.object({
  code: z.string(),
  description: z.string(),
})
export type CnaeActivity = z.infer<typeof CnaeActivity>

export const CompanyProfile = z.object({
  taxId: z.string(),
  isMei: z.boolean(),
  taxRegime: TaxRegime,
  primaryActivity: CnaeActivity,
  secondaryActivities: z.array(CnaeActivity),
  companySize: CompanySize,
  legalNature: z.string(),
  registrationStatus: z.string(),
  shareCapital: z.number(),
  activityStartedAt: z.string(),
})
export type CompanyProfile = z.infer<typeof CompanyProfile>

export const UnitFiscal = z.union([
  z.object({ kind: z.literal('informal') }),
  z.object({
    kind: z.literal('company'),
    taxId: z.string(),
    companyProfile: CompanyProfile,
    formalizedAt: z.string(),
  }),
])
export type UnitFiscal = z.infer<typeof UnitFiscal>

export const INFORMAL_UNIT_FISCAL: UnitFiscal = { kind: 'informal' }

export function isCompanyUnitFiscal(f: UnitFiscal): f is Extract<UnitFiscal, { kind: 'company' }> {
  return f.kind === 'company'
}

export function cnpjRaiz(taxId: string): string {
  return normalizeTaxId(taxId).slice(0, 8)
}

export function cnpjOrdem(taxId: string): string {
  return normalizeTaxId(taxId).slice(8, 12)
}

export function isMatrizCnpj(taxId: string): boolean {
  return cnpjOrdem(taxId) === '0001'
}

export function groupUnitsByRaiz<T extends { fiscal: UnitFiscal }>(
  units: readonly T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const unit of units) {
    if (!isCompanyUnitFiscal(unit.fiscal)) continue
    const raiz = cnpjRaiz(unit.fiscal.taxId)
    const group = groups.get(raiz)
    if (group) group.push(unit)
    else groups.set(raiz, [unit])
  }
  return groups
}

export const ACTIVE_REGISTRATION_STATUS = 'ATIVA'

export function isActiveRegistrationStatus(status: string): boolean {
  return status.trim().toUpperCase() === ACTIVE_REGISTRATION_STATUS
}
