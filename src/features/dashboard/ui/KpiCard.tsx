import { StatCard, type StatTrend } from '@cbrl/design'

export type KpiCardProps = {
  label: string
  formattedValue: string
  previousFormatted?: string | null
  deltaPct?: number | null
  goodIfUp?: boolean
}

function deltaTrend(
  pct: number | null | undefined,
  goodIfUp: boolean,
  previousFormatted: string,
): StatTrend {
  const label = `${formatDelta(pct)} vs ${previousFormatted}`
  if (pct === null || pct === undefined || pct === 0) {
    return { direction: 'flat', label, tone: 'neutral' }
  }
  const up = pct > 0
  return { direction: up ? 'up' : 'down', label, tone: up === goodIfUp ? 'positive' : 'negative' }
}

function formatDelta(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return '—'
  if (pct === 0) return '0%'
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

export function KpiCard({
  label,
  formattedValue,
  previousFormatted,
  deltaPct,
  goodIfUp = true,
}: KpiCardProps) {
  if (previousFormatted === null || previousFormatted === undefined) {
    return <StatCard label={label} value={formattedValue} hint="Snapshot atual" />
  }
  return (
    <StatCard
      label={label}
      value={formattedValue}
      trend={deltaTrend(deltaPct, goodIfUp, previousFormatted)}
    />
  )
}

export function formatCount(n: number): string {
  return n.toLocaleString('pt-BR')
}

export function formatPercent(pct: number): string {
  return `${pct.toFixed(1).replace('.', ',')}%`
}

export function deltaPctFor(current: number, previous: number | null): number | null {
  if (previous === null) return null
  if (previous === 0) return current === 0 ? 0 : null
  return Math.round(((current - previous) / previous) * 1000) / 10
}
