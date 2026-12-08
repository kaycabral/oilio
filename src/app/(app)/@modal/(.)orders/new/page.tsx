import { connection } from 'next/server'
import { OrderDialogPage } from '@/app/(app)/orders/order-dialog-page'

export default async function InterceptedNewOrderPage() {
  await connection()
  return <OrderDialogPage orderId={null} searchParams={{}} />
}
