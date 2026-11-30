import type { ReportsPageProps } from '@/features/reports/adapters/load-reports'
import { PageHeader } from '@cbrl/design'
import { CommissionReport } from './CommissionReport'
import { SalesReport } from './SalesReport'

export function ReportsView({ range, sales, commissions, canMarkPaid }: ReportsPageProps) {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Relatórios"
        description="Desempenho do negócio: vendas por período e comissões por membro."
      />

      {sales ? (
        <SalesReport
          movements={sales.movements}
          totals={sales.totals}
          unitNameById={sales.unitNameById}
          period={range.period}
          fromDate={range.fromDate}
          toDate={range.toDate}
        />
      ) : null}

      {commissions ? (
        <CommissionReport
          commissions={commissions.commissions}
          summary={commissions.summary}
          byMember={commissions.byMember}
          coveredByMember={commissions.coveredByMember}
          members={commissions.members}
          memberNameByUserId={commissions.memberNameByUserId}
          fromDate={range.fromDate}
          toDate={range.toDate}
          fromIso={range.fromIso}
          toIso={range.toIso}
          memberFilter={commissions.memberFilter}
          statusFilter={commissions.statusFilter}
          canMarkPaid={canMarkPaid}
        />
      ) : null}
    </div>
  )
}
