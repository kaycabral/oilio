import { type CommissionRule, type TaxIdentity } from '@/domain'
import { formCents, formString } from '@/shared/form-data'
import { parseTaxIdentityFromForm } from '@/shared/org/tax-identity'

export type MemberOperationPayload = {
  taxIdentity: TaxIdentity | null
  defaultCommission: CommissionRule | null
  unitIds: string[]
  catalogServiceIds: string[]
  serviceCommissions: ServiceCommissionInput[]
}

export type ServiceCommissionInput = { serviceId: string; commission: CommissionRule }

export const serviceCommissionKindField = (serviceId: string) =>
  `serviceCommissionKind:${serviceId}`
export const serviceCommissionValueField = (serviceId: string) =>
  `serviceCommissionValue:${serviceId}`

function parseServiceCommission(
  formData: FormData,
  serviceId: string,
): CommissionRule | null | string {
  if (formString(formData, serviceCommissionValueField(serviceId)).trim() === '') return null
  const kind = formString(formData, serviceCommissionKindField(serviceId))
  if (kind === 'fixed') {
    const cents = formCents(formData, serviceCommissionValueField(serviceId))
    if (cents === null) return 'Comissão por serviço inválida'
    return { kind, value: cents }
  }
  if (kind !== 'percentage') return 'Comissão por serviço inválida'
  const raw = Number(formString(formData, serviceCommissionValueField(serviceId)).replace(',', '.'))
  if (!Number.isInteger(raw) || raw < 0 || raw > 100) {
    return 'Comissão por serviço: use um percentual inteiro de 0 a 100'
  }
  return { kind, value: raw }
}

export function parseServiceCommissions(
  formData: FormData,
  catalogServiceIds: readonly string[],
): ServiceCommissionInput[] | string {
  const out: ServiceCommissionInput[] = []
  for (const serviceId of catalogServiceIds) {
    const commission = parseServiceCommission(formData, serviceId)
    if (typeof commission === 'string') return commission
    if (commission) out.push({ serviceId, commission })
  }
  return out
}

export function parseMemberOperationForm(formData: FormData): MemberOperationPayload | string {
  const taxIdentity = parseTaxIdentityFromForm(formData)
  if (typeof taxIdentity === 'string') return taxIdentity

  const commissionKind = formString(formData, 'commissionKind')
  let defaultCommission: CommissionRule | null = null
  if (commissionKind === 'percentage' || commissionKind === 'fixed') {
    if (commissionKind === 'fixed') {
      const cents = formCents(formData, 'commissionValue')
      if (cents === null) return 'Valor de comissão inválido'
      defaultCommission = { kind: commissionKind, value: cents }
    } else {
      const raw = Number(formString(formData, 'commissionValue').replace(',', '.'))
      if (!Number.isFinite(raw) || raw < 0) return 'Valor de comissão inválido'
      defaultCommission = { kind: commissionKind, value: raw }
    }
  }

  const unitIds = Array.from(
    new Set(
      formData.getAll('unitIds').filter((u): u is string => typeof u === 'string' && u.length > 0),
    ),
  )
  if (unitIds.length === 0) {
    return 'Profissional precisa estar vinculado a pelo menos 1 unidade'
  }

  const catalogServiceIds = Array.from(
    new Set(
      formData
        .getAll('catalogServiceIds')
        .filter((s): s is string => typeof s === 'string' && s.length > 0),
    ),
  )

  const serviceCommissions = parseServiceCommissions(formData, catalogServiceIds)
  if (typeof serviceCommissions === 'string') return serviceCommissions

  return { taxIdentity, defaultCommission, unitIds, catalogServiceIds, serviceCommissions }
}
