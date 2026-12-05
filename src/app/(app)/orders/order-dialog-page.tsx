import { loadOrderDetail } from '@/features/orders/adapters/load-order-detail'
import { OrderDialogRoute } from '@/features/orders/ui/OrderDialogRoute'
import { notFound } from 'next/navigation'

export type OrderDialogSearchParams = { confirm?: string; pay?: string }

export async function OrderDialogPage({
  orderId,
  searchParams,
}: {
  orderId: string | null
  searchParams: OrderDialogSearchParams
}) {
  const detail = await loadOrderDetail(orderId)
  if (!detail) notFound()
  return (
    <OrderDialogRoute
      {...detail}
      initialConfirm={searchParams.confirm === '1'}
      initialPaymentMethod={searchParams.pay ?? ''}
    />
  )
}
