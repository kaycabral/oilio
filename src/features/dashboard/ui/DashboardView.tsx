import type { DashboardPageProps } from '@/features/dashboard/adapters/load-dashboard'
import { formatBRLFromCents } from '@cbrl/br/money'
import { PageHeader } from '@cbrl/design'
import { DashboardFilters } from './DashboardFilters'
import { KpiCard, deltaPctFor, formatCount, formatPercent } from './KpiCard'
import { PendenciesPanel } from './PendenciesPanel'
import { TrendChart } from './TrendChart'

export function DashboardView({
  filters,
  kpis,
  trendPoints,
  pendencies,
  unitsById,
  customersById,
  offersPlans,
}: DashboardPageProps) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Painel"
        actions={
          <DashboardFilters
            selectedPeriod={filters.period}
            fromDate={filters.fromDate}
            toDate={filters.toDate}
            todayDate={filters.todayDate}
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {offersPlans ? (
          <>
            <KpiCard
              label="MRR"
              formattedValue={formatBRLFromCents(kpis.mrrCents.value)}
              previousFormatted={null}
            />
            <KpiCard
              label="ARR"
              formattedValue={formatBRLFromCents(kpis.arrCents.value)}
              previousFormatted={null}
            />
            <KpiCard
              label="Assinantes ativos"
              formattedValue={formatCount(kpis.activeSubscribers.value)}
              previousFormatted={null}
            />
          </>
        ) : null}
        <KpiCard
          label="Faturamento"
          formattedValue={formatBRLFromCents(kpis.revenueCents.value)}
          previousFormatted={
            kpis.revenueCents.previousValue !== null
              ? formatBRLFromCents(kpis.revenueCents.previousValue)
              : null
          }
          deltaPct={deltaPctFor(kpis.revenueCents.value, kpis.revenueCents.previousValue)}
        />
        <KpiCard
          label="Ocupação"
          formattedValue={formatPercent(kpis.occupancyPct.value)}
          previousFormatted={
            kpis.occupancyPct.previousValue !== null
              ? formatPercent(kpis.occupancyPct.previousValue)
              : null
          }
          deltaPct={deltaPctFor(kpis.occupancyPct.value, kpis.occupancyPct.previousValue)}
        />
        <KpiCard
          label="Ticket médio"
          formattedValue={formatBRLFromCents(kpis.averageTicketCents.value)}
          previousFormatted={
            kpis.averageTicketCents.previousValue !== null
              ? formatBRLFromCents(kpis.averageTicketCents.previousValue)
              : null
          }
          deltaPct={deltaPctFor(
            kpis.averageTicketCents.value,
            kpis.averageTicketCents.previousValue,
          )}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TrendChart points={trendPoints} />
        </div>
        <PendenciesPanel
          pendencies={pendencies}
          unitsById={unitsById}
          customersById={customersById}
        />
      </div>
    </div>
  )
}
