'use client'

import type { OrderDetailProps } from '@/features/orders/ui/OrderDialog'
import { OrderDialogFrame } from '@/features/orders/ui/OrderDialogFrame'
import { OrderDialogRoute } from '@/features/orders/ui/OrderDialogRoute'

/** New sale opened from the sidebar "+": a dialog over the current page, no navigation. */
export function ShellOrderDialog({
  detail,
  onOpenChange,
}: {
  detail: OrderDetailProps
  onOpenChange: (open: boolean) => void
}) {
  return (
    <OrderDialogFrame entry="shell" onClose={() => onOpenChange(false)}>
      <OrderDialogRoute {...detail} initialConfirm={false} initialPaymentMethod="" />
    </OrderDialogFrame>
  )
}
