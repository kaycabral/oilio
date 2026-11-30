'use client'

import { FiltersMenu } from '@/components/filters-menu'
import {
  DASHBOARD_PERIODS,
  DEFAULT_PERIOD,
  type DashboardPeriod,
  periodLabel,
} from '@/features/dashboard/core/filters'
import { toRoute } from '@/shared/routes'
import {
  Button,
  DateField,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export type DashboardFiltersProps = {
  selectedPeriod: DashboardPeriod
  fromDate: string
  toDate: string
}

function dashboardHref(period: DashboardPeriod, from: string, to: string): string {
  const sp = new URLSearchParams()
  if (period !== DEFAULT_PERIOD) sp.set('period', period)
  if (period === 'custom') {
    if (from) sp.set('from', from)
    if (to) sp.set('to', to)
  }
  const qs = sp.toString()
  return qs ? `/dashboard?${qs}` : '/dashboard'
}

export function DashboardFilters({ selectedPeriod, fromDate, toDate }: DashboardFiltersProps) {
  const router = useRouter()
  const [customOpen, setCustomOpen] = useState(false)

  function navigate(period: DashboardPeriod, from = fromDate, to = toDate) {
    router.push(toRoute(dashboardHref(period, from, to)))
  }

  return (
    <>
      <FiltersMenu
        onClear={() => navigate(DEFAULT_PERIOD)}
        choices={[
          {
            key: 'period',
            label: 'Período',
            allValue: DEFAULT_PERIOD,
            value: selectedPeriod,
            onChange: (value) => {
              if (value === 'custom') return setCustomOpen(true)
              const period = DASHBOARD_PERIODS.find((p) => p === value)
              if (period) navigate(period)
            },
            options: DASHBOARD_PERIODS.map((p) => ({
              value: p,
              label: p === 'custom' ? 'Personalizado…' : periodLabel(p),
            })),
          },
        ]}
      />
      {customOpen ? (
        <CustomPeriodDialog
          fromDate={fromDate}
          toDate={toDate}
          onOpenChange={setCustomOpen}
          onApply={(from, to) => navigate('custom', from, to)}
        />
      ) : null}
    </>
  )
}

function CustomPeriodDialog({
  fromDate,
  toDate,
  onOpenChange,
  onApply,
}: {
  fromDate: string
  toDate: string
  onOpenChange: (open: boolean) => void
  onApply: (from: string, to: string) => void
}) {
  const [from, setFrom] = useState(fromDate)
  const [to, setTo] = useState(toDate)
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Período</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="dashboard-filter-from">De</FieldLabel>
            <DateField
              id="dashboard-filter-from"
              aria-label="Data inicial"
              value={from}
              max={to || undefined}
              placeholder="Início"
              onValueChange={setFrom}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="dashboard-filter-to">Até</FieldLabel>
            <DateField
              id="dashboard-filter-to"
              aria-label="Data final"
              value={to}
              min={from || undefined}
              placeholder="Fim"
              onValueChange={setTo}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button
            disabled={!from || !to}
            onClick={() => {
              onApply(from, to)
              onOpenChange(false)
            }}
          >
            Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
