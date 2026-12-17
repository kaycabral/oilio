'use client'

import { PAYMENT_METHODS, type PaymentMethod } from '@/domain'
import { Skeleton } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useLayoutEffect, useRef, useState } from 'react'
import { OrderDialog, type OrderDetailProps } from './OrderDialog'

function paymentMethodOf(raw: string): PaymentMethod | '' {
  return PAYMENT_METHODS.find((m) => m === raw) ?? ''
}

/** @remarks Keeps the closing step and the chosen payment across reloads of the sale (each save re-renders it with fresh data); a status change (closed, reopened) ends the closing step. Hiding the route (`<Activity>`) ends it too, but only after a microtask: Strict Mode's synchronous effect replay in dev re-mounts first and keeps the step the URL asked for (#400). */
export function OrderDialogRoute({
  initialConfirm,
  initialPaymentMethod,
  ...detail
}: OrderDetailProps & { initialConfirm: boolean; initialPaymentMethod: string }) {
  const router = useRouter()
  const [confirmRequested, setConfirmRequested] = useState(initialConfirm)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>(() =>
    paymentMethodOf(initialPaymentMethod),
  )
  const mountedRef = useRef(false)
  useLayoutEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      queueMicrotask(() => {
        if (!mountedRef.current) setConfirmRequested(false)
      })
    }
  }, [])
  const status = detail.order?.status ?? null
  const [seenStatus, setSeenStatus] = useState(status)
  if (status !== seenStatus) {
    setSeenStatus(status)
    setConfirmRequested(false)
  }

  return (
    <OrderDialog
      key={detail.order ? `${detail.order.id}:${detail.order.updatedAt}` : 'new'}
      {...detail}
      confirmRequested={confirmRequested}
      onConfirmRequestedChange={setConfirmRequested}
      paymentMethod={paymentMethod}
      onPaymentMethodChange={setPaymentMethod}
      onRefresh={() => router.refresh()}
      onCreatedForClosing={(orderId) => {
        const params = new URLSearchParams({ confirm: '1' })
        if (paymentMethod) params.set('pay', paymentMethod)
        router.replace(`/orders/${orderId}?${params.toString()}`)
      }}
    />
  )
}

export function OrderDialogSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Carregando venda">
      <Skeleton className="h-5 w-20" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-9 w-full" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
