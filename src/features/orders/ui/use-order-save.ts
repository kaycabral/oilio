'use client'

import type { Order } from '@/domain'
import { saveOrder } from '@/features/orders/adapters/save-order.actions'
import type { DraftChanges } from '@/features/orders/core/order-draft'
import { openPrintTab } from '@/shared/lib/print-document'
import type { TransitionStartFunction } from 'react'
import { toast } from 'sonner'
import { printSale } from './print-sale'

export function useOrderSave({
  order,
  changes,
  dirty,
  startSaving,
  setError,
  close,
  onConfirmRequestedChange,
  onCreated,
}: {
  order: Order | null
  changes: DraftChanges
  dirty: boolean
  startSaving: TransitionStartFunction
  setError: (error: string | null) => void
  close: () => void
  onConfirmRequestedChange: (confirm: boolean) => void
  onCreated: (orderId: string, next: 'close' | 'print') => void
}) {
  function save(then: (orderId: string) => void | Promise<void>, onFail?: () => void) {
    setError(null)
    startSaving(async () => {
      const res = await saveOrder({ orderId: order?.id ?? null, ...changes })
      if (!res.ok) {
        setError(res.error)
        onFail?.()
        return
      }
      for (const notice of res.notices) toast.warning(notice)
      await then(res.orderId)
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
      else onCreated(orderId, 'close')
    })
  }

  function onPrint() {
    const tab = openPrintTab()
    if (!dirty && order) {
      void printSale(order.id, tab)
      return
    }
    save(
      async (orderId) => {
        toast.success(order ? 'Venda salva' : 'Venda salva como aberta')
        await printSale(orderId, tab)
        if (!order) onCreated(orderId, 'print')
      },
      () => tab?.close(),
    )
  }

  return { onDone, onStartClosing, onPrint }
}
