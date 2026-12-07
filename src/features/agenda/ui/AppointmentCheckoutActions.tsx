'use client'

import { type AppointmentStatus } from '@/domain'
import {
  finishService,
  openAppointmentSale,
  type ServiceMutationResult,
  startService,
} from '@/features/agenda/adapters/agenda.actions'
import { type CheckoutState } from '@/features/agenda/core/checkout-state'
import { Button } from '@cbrl/design'
import { useState, useTransition } from 'react'

type Mutation = (appointmentId: string) => Promise<ServiceMutationResult>

/**
 * @remarks Next step for an appointment in the agenda: start, finish and charge without leaving it. Charging opens the sale over the agenda; closing it unpaid leaves the appointment marked as "a cobrar".
 */
export function AppointmentCheckoutActions({
  appointmentId,
  state,
  orderId,
  canCharge,
  onDone,
  onOpenSale,
}: {
  appointmentId: string
  state: CheckoutState
  orderId: string | null
  canCharge: boolean
  onDone: (settled: AppointmentStatus | null) => void
  onOpenSale: (orderId: string) => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(mutation: Mutation, openSale: boolean, settles: AppointmentStatus | null = null) {
    setError(null)
    startTransition(async () => {
      const res = await mutation(appointmentId)
      if (!res.ok) {
        setError(res.error)
        return
      }
      if (openSale) onOpenSale(res.orderId)
      else onDone(settles)
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <CheckoutButtons
        state={state}
        orderId={orderId}
        canCharge={canCharge}
        pending={pending}
        run={run}
        onOpenSale={onOpenSale}
      />
      {error ? <p className="text-destructive text-ui">{error}</p> : null}
    </div>
  )
}

function CheckoutButtons({
  state,
  orderId,
  canCharge,
  pending,
  run,
  onOpenSale,
}: {
  state: CheckoutState
  orderId: string | null
  canCharge: boolean
  pending: boolean
  run: (mutation: Mutation, openSale: boolean, settles?: AppointmentStatus) => void
  onOpenSale: (orderId: string) => void
}) {
  switch (state) {
    case 'scheduled':
      return (
        <Button
          className="w-full"
          disabled={pending}
          onClick={() => run(startService, false, 'in_service')}
        >
          ▶ Iniciar atendimento
        </Button>
      )
    case 'in_service':
      return canCharge ? (
        <>
          <Button className="w-full" disabled={pending} onClick={() => run(finishService, true)}>
            Finalizar e cobrar
          </Button>
          <Button
            variant="outline"
            className="w-full"
            disabled={pending}
            onClick={() => run(finishService, false, 'completed')}
          >
            Finalizar, cobrar depois
          </Button>
        </>
      ) : (
        <Button
          className="w-full"
          disabled={pending}
          onClick={() => run(finishService, false, 'completed')}
        >
          Finalizar atendimento
        </Button>
      )
    case 'to_charge':
      return canCharge ? (
        <Button
          className="w-full"
          disabled={pending}
          onClick={() => run(openAppointmentSale, true)}
        >
          Cobrar
        </Button>
      ) : (
        <p className="text-muted-foreground text-ui">Atendido · aguardando cobrança</p>
      )
    case 'paid':
      return orderId ? (
        <Button variant="outline" className="w-full" onClick={() => onOpenSale(orderId)}>
          Ver venda
        </Button>
      ) : null
    default:
      return null
  }
}
