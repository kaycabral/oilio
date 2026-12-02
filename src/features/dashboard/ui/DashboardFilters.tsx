'use client'

import {
  DEFAULT_PERIOD,
  type DashboardPeriod,
  dashboardPeriodPresets,
} from '@/features/dashboard/core/filters'
import { toRoute } from '@/shared/routes'
import { FilterMenu } from '@cbrl/design'
import { useRouter } from 'next/navigation'

export type DashboardFiltersProps = {
  selectedPeriod: DashboardPeriod
  fromDate: string
  toDate: string
  todayDate: string
}

function dashboardHref(period: DashboardPeriod, from = '', to = ''): string {
  const sp = new URLSearchParams()
  if (period !== DEFAULT_PERIOD) sp.set('period', period)
  if (period === 'custom') {
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
  }
  const qs = sp.toString()
  return qs ? `/dashboard?${qs}` : '/dashboard'
}

export function DashboardFilters({
  selectedPeriod,
  fromDate,
  toDate,
  todayDate,
}: DashboardFiltersProps) {
  const router = useRouter()
  const presets = dashboardPeriodPresets(todayDate)

  function onChange(from: string, to: string) {
    const preset = presets.find((p) => p.from === from && p.to === to)
    if (preset) return router.push(toRoute(dashboardHref(preset.key)))
    if (!from || !to) return router.push(toRoute(dashboardHref(DEFAULT_PERIOD)))
    router.push(toRoute(dashboardHref('custom', from, to)))
  }

  return (
    <FilterMenu
      activeCount={selectedPeriod === DEFAULT_PERIOD ? 0 : 1}
      onClear={() => router.push(toRoute(dashboardHref(DEFAULT_PERIOD)))}
      layout="flat"
      filters={[
        {
          key: 'period',
          kind: 'period',
          label: 'Período',
          from: fromDate,
          to: toDate,
          presets,
          max: todayDate,
          onChange,
        },
      ]}
    />
  )
}
