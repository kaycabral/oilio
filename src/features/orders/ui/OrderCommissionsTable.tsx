'use client'

import { type Commission, type LiquidationStatus, liquidationStatusOf } from '@/domain'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Badge, List } from '@cbrl/design'
import { HandCoins } from 'lucide-react'

const LIQUIDATION_LABEL: Record<LiquidationStatus, string> = {
  pendente: 'Pendente',
  pago: 'Pago',
}

const LIQUIDATION_TONE: Record<LiquidationStatus, 'warning' | 'success'> = {
  pendente: 'warning',
  pago: 'success',
}

export function OrderCommissionsTable({
  commissions,
  memberByUserId,
}: {
  commissions: Commission[]
  memberByUserId: Record<string, OrgMember>
}) {
  const totalCommission = commissions.reduce((acc, c) => acc + c.amountCents, 0)
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-ui font-semibold">Comissões geradas</h2>
        <span className="text-ui font-semibold tabular-nums">
          Total {formatBRLFromCents(totalCommission)}
        </span>
      </div>
      <List
        items={commissions}
        getKey={(c) => c.id}
        renderItem={(c) => {
          const status = liquidationStatusOf(c)
          const basis =
            c.commissionKind === 'percentage'
              ? `${c.commissionValue}% de ${formatBRLFromCents(c.itemTotalCents)}`
              : 'valor fixo'
          return {
            icon: <HandCoins />,
            title: memberByUserId[c.attributedUserId]?.name ?? '—',
            badge: <Badge variant={LIQUIDATION_TONE[status]}>{LIQUIDATION_LABEL[status]}</Badge>,
            description: `${c.itemName} · ${basis}`,
            trailing: formatBRLFromCents(c.amountCents),
          }
        }}
      />
    </section>
  )
}
