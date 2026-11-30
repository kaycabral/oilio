import type { TrendPoint } from '@/features/dashboard/core/trend'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Card, CardContent, CardDescription, CardTitle, Skeleton } from '@cbrl/design'
import dynamic from 'next/dynamic'
import { formatCount } from './KpiCard'

export type TrendChartProps = {
  points: TrendPoint[]
}

const TrendChartPlot = dynamic(() => import('./TrendChartPlot'), {
  loading: () => <Skeleton className="h-[240px] w-full" />,
})

export function TrendChart({ points }: TrendChartProps) {
  const totalRevenue = points.reduce((acc, p) => acc + p.revenueCents, 0)
  const totalSubs = points.reduce((acc, p) => acc + p.newSubs, 0)

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <CardDescription>Tendência diária</CardDescription>
            <CardTitle className="mt-1 text-lg">Faturamento × novos assinantes</CardTitle>
          </div>
          <div className="flex gap-4 text-xs">
            <Legend
              swatch="bg-emerald-500"
              label={`Faturamento (${formatBRLFromCents(totalRevenue)})`}
            />
            <Legend swatch="bg-sky-500" label={`Novos assinantes (${formatCount(totalSubs)})`} />
          </div>
        </div>

        {points.length === 0 ? (
          <div className="text-muted-foreground py-12 text-center text-sm">
            Sem dados no período.
          </div>
        ) : (
          <TrendChartPlot points={points} />
        )}
      </CardContent>
    </Card>
  )
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`block h-2 w-2 rounded-full ${swatch}`} />
      <span className="text-muted-foreground">{label}</span>
    </span>
  )
}
