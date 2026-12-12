import type { CommissionRule } from '@/domain'
import { formatAmountFromCents } from '@cbrl/br/money'

export type CommissionKind = 'none' | 'percentage' | 'fixed'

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

export function catalogItemDeleteDescription(removable: boolean): string {
  return removable
    ? 'O item será removido em definitivo. Nenhuma comanda aberta ou assinatura ativa o referencia.'
    : 'O item está em comanda aberta ou coberto por assinatura ativa. Ele sai do catálogo, mas os vínculos atuais mantêm o registro congelado.'
}
