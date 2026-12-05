import { OrderDialogFrame } from '@/features/orders/ui/OrderDialogFrame'
import { connection } from 'next/server'
import { OrderDialogPage, type OrderDialogSearchParams } from '../order-dialog-page'
import { OrdersListSection } from '../orders-list-section'

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<OrderDialogSearchParams>
}) {
  await connection()
  const { id } = await params
  return (
    <>
      <OrdersListSection params={{}} />
      <OrderDialogFrame entry="page">
        <OrderDialogPage orderId={id} searchParams={await searchParams} />
      </OrderDialogFrame>
    </>
  )
}
