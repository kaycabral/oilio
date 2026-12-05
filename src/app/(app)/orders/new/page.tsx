import { OrderDialogFrame } from '@/features/orders/ui/OrderDialogFrame'
import { connection } from 'next/server'
import { OrderDialogPage } from '../order-dialog-page'
import { OrdersListSection } from '../orders-list-section'

export default async function NewOrderPage() {
  await connection()
  return (
    <>
      <OrdersListSection params={{}} />
      <OrderDialogFrame entry="page">
        <OrderDialogPage orderId={null} searchParams={{}} />
      </OrderDialogFrame>
    </>
  )
}
