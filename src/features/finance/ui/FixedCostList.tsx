'use client'

import type { FixedCost } from '@/domain'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, List } from '@cbrl/design'
import { Receipt } from 'lucide-react'
import { FIXED_COST_CATEGORY_LABELS } from './FixedCostForm'
import { FixedCostRowActions } from './FixedCostRowActions'

export function FixedCostList({ fixedCosts }: { fixedCosts: readonly FixedCost[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Custos fixos</CardTitle>
        <CardDescription>Vigentes na unidade.</CardDescription>
      </CardHeader>
      <CardContent>
        <List
          bordered={false}
          items={fixedCosts}
          getKey={(cost) => cost.id}
          empty={{
            icon: <Receipt />,
            title: 'Nenhum custo fixo',
            description: 'Adicione o primeiro custo fixo para ver o ponto de equilíbrio.',
          }}
          renderItem={(cost) => ({
            icon: <Receipt />,
            title: cost.name,
            description: FIXED_COST_CATEGORY_LABELS[cost.category],
            trailing: formatBRLFromCents(cost.amountCents),
            actions: <FixedCostRowActions cost={cost} />,
          })}
        />
      </CardContent>
    </Card>
  )
}
