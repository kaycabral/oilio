import type { CatalogItemUnitOverride, CommissionRule, StoredUnit } from '@/domain'
import { formatAmountFromCents } from '@cbrl/br/money'

export type CommissionKind = 'none' | 'percentage' | 'fixed'
export type OverrideCommissionKind = 'inherit' | 'none' | 'percentage' | 'fixed'

export const COMMISSION_KIND_LABELS: Record<CommissionKind, string> = {
  none: 'Sem comissão',
  percentage: 'Percentual',
  fixed: 'Valor fixo',
}

export function formatCents(cents: number | undefined): string {
  if (cents === undefined) return ''
  return formatAmountFromCents(cents)
}

export function formatCommissionInput(c: CommissionRule | null | undefined): string {
  if (!c) return ''
  return c.kind === 'fixed' ? formatAmountFromCents(c.value) : String(c.value)
}

export function commissionKindFor(c: CommissionRule | null | undefined): CommissionKind {
  if (c == null) return 'none'
  return c.kind
}

const OVERRIDE_COMMISSION_KINDS: readonly OverrideCommissionKind[] = [
  'inherit',
  'none',
  'percentage',
  'fixed',
]

export function isOverrideCommissionKind(value: string): value is OverrideCommissionKind {
  return (OVERRIDE_COMMISSION_KINDS as readonly string[]).includes(value)
}

export function overrideCommissionKindFor(
  override: CatalogItemUnitOverride,
): OverrideCommissionKind {
  if (override.commission === undefined) return 'inherit'
  if (override.commission === null) return 'none'
  return override.commission.kind
}

export function resolveCatalogUnitScope(
  itemUnitIds: readonly string[] | null,
  units: readonly StoredUnit[],
  activeUnitId: string | null,
): { professionalUnitIds: string[]; overrideUnitIds: string[] } {
  if (activeUnitId === null) {
    return {
      professionalUnitIds: [...(itemUnitIds ?? units.map((u) => u.id))],
      overrideUnitIds: [],
    }
  }
  const shared =
    itemUnitIds !== null && itemUnitIds.length > 1 && itemUnitIds.includes(activeUnitId)
  return { professionalUnitIds: [activeUnitId], overrideUnitIds: shared ? [activeUnitId] : [] }
}

export function catalogItemDeleteDescription(removable: boolean): string {
  return removable
    ? 'O item será removido em definitivo. Nenhuma comanda aberta ou assinatura ativa o referencia.'
    : 'O item está em comanda aberta ou coberto por assinatura ativa. Ele sai do catálogo, mas os vínculos atuais mantêm o registro congelado.'
}
