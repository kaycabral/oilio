'use client'

import type { DashboardPendencies } from '@/features/dashboard/core/pendencies'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Card, CardContent, CardDescription, CardTitle, List } from '@cbrl/design'
import { Receipt, UserRound } from 'lucide-react'
import Link from 'next/link'

export type PendenciesPanelProps = {
  pendencies: DashboardPendencies
  unitsById: Record<string, string>
  customersById: Record<string, string>
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function formatHoursOpen(h: number): string {
  if (h >= 48) return `${Math.floor(h / 24)} dias em aberto`
  return `${h}h em aberto`
}

function formatDaysInactive(d: number): string {
  return `${d} dias sem visitar`
}

export function PendenciesPanel({ pendencies, unitsById, customersById }: PendenciesPanelProps) {
  const { openOrders, inactiveCustomers } = pendencies
  const totalCount = openOrders.length + inactiveCustomers.length

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <div>
          <CardDescription>Pendências</CardDescription>
          <CardTitle className="text-title mt-1">
            {totalCount === 0
              ? 'Nada pendente'
              : plural(totalCount, 'item para olhar', 'itens para olhar')}
          </CardTitle>
        </div>

        {totalCount === 0 ? (
          <p className="text-muted-foreground text-ui">
            Vendas em dia. Sem clientes inativos no momento.
          </p>
        ) : (
          <div className="space-y-5">
            {openOrders.length > 0 ? (
              <section aria-labelledby="pendencies-orders">
                <h3
                  id="pendencies-orders"
                  className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase"
                >
                  Vendas em aberto
                </h3>
                <List
                  bordered={false}
                  items={openOrders}
                  getKey={(c) => c.id}
                  linkComponent={Link}
                  renderItem={(c) => ({
                    icon: <Receipt />,
                    title: c.customerId
                      ? (customersById[c.customerId] ?? 'Cliente desconhecido')
                      : 'Venda avulsa',
                    description: `${unitsById[c.unitId] ?? '—'} · ${formatHoursOpen(c.hoursOpen)}`,
                    trailing: formatBRLFromCents(c.totalCents),
                    href: `/orders?order=${c.id}`,
                  })}
                />
              </section>
            ) : null}

            {inactiveCustomers.length > 0 ? (
              <section aria-labelledby="pendencies-customers">
                <h3
                  id="pendencies-customers"
                  className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase"
                >
                  Clientes inativos
                </h3>
                <List
                  bordered={false}
                  items={inactiveCustomers}
                  getKey={(c) => c.id}
                  linkComponent={Link}
                  renderItem={(c) => ({
                    icon: <UserRound />,
                    title: c.name,
                    description: formatDaysInactive(c.daysInactive),
                    href: `/customers?q=${encodeURIComponent(c.name)}`,
                  })}
                />
              </section>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
