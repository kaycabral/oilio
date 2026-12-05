import { connection } from 'next/server'
import { OrderDialogPage } from '../../order-dialog-page'

export default async function InterceptedNewOrderPage() {
  await connection()
  return <OrderDialogPage orderId={null} searchParams={{}} />
}
