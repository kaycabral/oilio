'use client'

import { type Appointment } from '@/domain'
import { type AppointmentOrderLink, checkoutStateOf } from '@/features/agenda/core/checkout-state'
import { Button } from '@cbrl/design'
import { useMemo } from 'react'
import { type AppointmentCheckout } from './AppointmentStatusActions'

const NO_IDS: ReadonlySet<string> = new Set()

export function useToChargeIds(
  enabled: boolean,
  appointments: readonly Appointment[],
  orderLinks: Record<string, AppointmentOrderLink>,
): ReadonlySet<string> {
  return useMemo(() => {
    if (!enabled) return NO_IDS
    return new Set(
      appointments
        .filter((a) => checkoutStateOf(a.status, orderLinks[a.id]) === 'to_charge')
        .map((a) => a.id),
    )
  }, [enabled, appointments, orderLinks])
}

export function appointmentCheckout(
  appointment: Appointment | null,
  orderLinks: Record<string, AppointmentOrderLink>,
  canCharge: boolean,
  onOpenSale: (orderId: string) => void,
): AppointmentCheckout {
  const link = appointment ? orderLinks[appointment.id] : undefined
  return {
    state: appointment ? checkoutStateOf(appointment.status, link) : 'scheduled',
    orderId: link?.orderId ?? null,
    canCharge,
    onOpenSale,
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
      title="Destacar atendimentos finalizados que ainda não foram cobrados"
    >
      {count === 1 ? '1 a cobrar' : `${count} a cobrar`}
    </Button>
  )
}
