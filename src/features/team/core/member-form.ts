import type { CommissionRule, MemberOperation } from '@/domain'
import { formatAmountFromCents, formatBRLFromCents } from '@cbrl/br/money'

export type TaxKind = 'none' | 'individual' | 'company'
export type CommissionKind = 'none' | 'percentage' | 'fixed'

export const OPERATIONAL_LABELS: Record<MemberOperation['operationalStatus'], string> = {
  incomplete: 'Cadastro incompleto',
  operational: 'Operacional',
}

export const TAX_KIND_LABELS: Record<TaxKind, string> = {
  none: 'Sem informar',
  individual: 'Pessoa física',
  company: 'Pessoa jurídica',
}

export const COMMISSION_KIND_LABELS: Record<CommissionKind, string> = {
  none: 'Sem comissão',
  percentage: 'Percentual',
  fixed: 'Valor fixo',
}

export function memberCommissionValue(
  commission: MemberOperation['defaultCommission'] | undefined,
): string {
  if (commission?.kind === 'fixed') return formatAmountFromCents(commission.value)
  if (commission?.kind === 'percentage') return String(commission.value)
  return ''
}

export function commissionRuleLabel(rule: CommissionRule | null): string {
  if (!rule) return 'sem comissão'
  return rule.kind === 'percentage' ? `${rule.value}%` : formatBRLFromCents(rule.value)
}

export function initialMemberUnitIds(
  memberOperation: Pick<MemberOperation, 'unitIds'> | null,
  activeUnitId: string | null,
): Set<string> {
  const existing = memberOperation?.unitIds ?? []
  if (existing.length > 0) return new Set(existing)
  return new Set(activeUnitId != null ? [activeUnitId] : [])
}

export function computeEligibleServices<T extends { unitId: string }>(
  services: T[],
  selectedUnitIds: Set<string>,
): T[] {
  return services.filter((svc) => selectedUnitIds.has(svc.unitId))
}
