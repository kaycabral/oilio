import { OrderDialogPage, type OrderDialogSearchParams } from '@/app/(app)/orders/order-dialog-page'
import { connection } from 'next/server'

export default async function AgendaInterceptedOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<OrderDialogSearchParams>
}) {
  await connection()
  const { id } = await params
  return <OrderDialogPage orderId={id} searchParams={await searchParams} />
}
