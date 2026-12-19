'use client'

import { PAYMENT_METHODS, type PaymentMethod } from '@/domain'
import { Skeleton, cn } from '@cbrl/design'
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

function SectionSkeleton({ labelWidth, bodyHeight }: { labelWidth: string; bodyHeight: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-5 items-center">
        <Skeleton className={cn('h-3.5', labelWidth)} />
      </div>
      <Skeleton className={cn('w-full', bodyHeight)} />
    </div>
  )
}

/** @remarks Same sections as the sale form (customer, items, summary), tall enough to fill the dialog so it does not grow when the sale arrives. */
export function OrderDialogSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Carregando venda">
      <SectionSkeleton labelWidth="w-14" bodyHeight="h-9" />
      <SectionSkeleton labelWidth="w-10" bodyHeight="h-84" />
      <SectionSkeleton labelWidth="w-16" bodyHeight="h-46" />
    </div>
  )
}
