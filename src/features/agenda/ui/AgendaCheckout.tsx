'use client'

import { type Appointment } from '@/domain'
import {
  type AppointmentOrderLink,
  checkoutStateOf,
  isPendingCharge,
} from '@/features/agenda/core/checkout-state'
import { Button } from '@cbrl/design'
import { useEffect, useMemo, useState } from 'react'
import { type AppointmentCheckout } from './AppointmentStatusActions'

const NO_IDS: ReadonlySet<string> = new Set()
const TICK_MS = 30_000

/** @remarks Current time, refreshed every 30s so appointments turn pending as their time runs out; null before mount to keep server and client renders equal. */
export function useNowMs(): number | null {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const id = window.setInterval(tick, TICK_MS)
    return () => window.clearInterval(id)
  }, [])
  return now
}

export function useToChargeIds(
  enabled: boolean,
  appointments: readonly Appointment[],
  orderLinks: Record<string, AppointmentOrderLink>,
  nowMs: number | null,
): ReadonlySet<string> {
  return useMemo(() => {
    if (!enabled || nowMs === null) return NO_IDS
    return new Set(
      appointments.filter((a) => isPendingCharge(a, orderLinks[a.id], nowMs)).map((a) => a.id),
    )
  }, [enabled, appointments, orderLinks, nowMs])
}

export function appointmentCheckout({
  appointment,
  orderLinks,
  canCharge,
  onOpenSale,
  onSettled,
  nowMs,
}: {
  appointment: Appointment | null
  orderLinks: Record<string, AppointmentOrderLink>
  canCharge: boolean
  onOpenSale: (orderId: string) => void
  onSettled: AppointmentCheckout['onSettled']
  nowMs: number
}): AppointmentCheckout {
  const link = appointment ? orderLinks[appointment.id] : undefined
  return {
    state: appointment ? checkoutStateOf(appointment, link, nowMs) : 'scheduled',
    orderId: link?.orderId ?? null,
    canCharge,
    onOpenSale,
    onSettled,
  }
}

export function ToChargeChip({
  count,
  active,
  onToggle,
}: {
  count: number
  active: boolean
  onToggle: () => void
}) {
  if (count === 0) return null
  return (
    <Button
      variant={active ? 'secondary' : 'outline'}
      size="sm"
      aria-pressed={active}
      onClick={onToggle}
      title="Destacar atendimentos que já aconteceram e ainda não foram cobrados"
    >
      {count === 1 ? '1 a cobrar' : `${count} a cobrar`}
    </Button>
  )
}
