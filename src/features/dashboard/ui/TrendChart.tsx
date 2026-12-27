import type { TrendPoint } from '@/features/dashboard/core/trend'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
} from '@cbrl/design'
import dynamic from 'next/dynamic'
import { formatCount } from './KpiCard'

export type TrendChartProps = {
  points: TrendPoint[]
}

const TrendChartPlot = dynamic(() => import('./TrendChartPlot'), {
  loading: () => <Skeleton className="h-60 w-full" />,
})

export function TrendChart({ points }: TrendChartProps) {
  const totalRevenue = points.reduce((acc, p) => acc + p.revenueCents, 0)
  const totalSubs = points.reduce((acc, p) => acc + p.newSubs, 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2>Faturamento × novos assinantes</h2>
        </CardTitle>
        <CardDescription>Tendência diária</CardDescription>
        <CardAction className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <Legend swatch="bg-data-1" label={`Faturamento (${formatBRLFromCents(totalRevenue)})`} />
          <Legend swatch="bg-data-2" label={`Novos assinantes (${formatCount(totalSubs)})`} />
        </CardAction>
      </CardHeader>
      <CardContent>
        {points.length === 0 ? (
          <div className="text-muted-foreground text-ui py-12 text-center">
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
