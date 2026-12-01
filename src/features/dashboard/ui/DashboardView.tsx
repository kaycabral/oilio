import type { DashboardPageProps } from '@/features/dashboard/adapters/load-dashboard'
import { type DashboardFilters as Filters, periodLabel } from '@/features/dashboard/core/filters'
import { formatBRLFromCents } from '@cbrl/br/money'
import { PageHeader } from '@cbrl/design'
import { DashboardFilters } from './DashboardFilters'
import { KpiCard, deltaPctFor, formatCount, formatPercent } from './KpiCard'
import { PendenciesPanel } from './PendenciesPanel'
import { TrendChart } from './TrendChart'

function shortDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

function filterSummary(filters: Filters): string {
  if (filters.period !== 'custom') return periodLabel(filters.period)
  return `${shortDate(filters.fromDate)} – ${shortDate(filters.toDate)}`
}

export function DashboardView({
  filters,
  kpis,
  trendPoints,
  pendencies,
  unitsById,
  customersById,
}: DashboardPageProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel"
        description={filterSummary(filters)}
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
