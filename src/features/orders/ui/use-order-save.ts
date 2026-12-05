'use client'

import type { Order } from '@/domain'
import { saveOrder } from '@/features/orders/adapters/save-order.actions'
import type { DraftChanges } from '@/features/orders/core/order-draft'
import type { TransitionStartFunction } from 'react'
import { toast } from 'sonner'

export function useOrderSave({
  order,
  changes,
  dirty,
  startSaving,
  setError,
  close,
  onConfirmRequestedChange,
  onCreatedForClosing,
}: {
  order: Order | null
  changes: DraftChanges
  dirty: boolean
  startSaving: TransitionStartFunction
  setError: (error: string | null) => void
  close: () => void
  onConfirmRequestedChange: (confirm: boolean) => void
  onCreatedForClosing: (orderId: string) => void
}) {
  function save(then: (orderId: string) => void) {
    setError(null)
    startSaving(async () => {
      const res = await saveOrder({ orderId: order?.id ?? null, ...changes })
      if (!res.ok) {
        setError(res.error)
        return
      }
      for (const notice of res.notices) toast.warning(notice)
      then(res.orderId)
    })
  }

  function onDone() {
    if (!dirty) {
      close()
      return
    }
    save(() => {
      toast.success(order ? 'Venda atualizada' : 'Venda criada')
      close()
    })
  }

  function onStartClosing() {
    if (!dirty && order) {
      onConfirmRequestedChange(true)
      return
    }
    save((orderId) => {
      if (order) onConfirmRequestedChange(true)
      else onCreatedForClosing(orderId)
    })
  }

  return { onDone, onStartClosing }
}
