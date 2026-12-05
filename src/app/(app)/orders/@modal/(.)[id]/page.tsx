import { connection } from 'next/server'
import { OrderDialogPage, type OrderDialogSearchParams } from '../../order-dialog-page'

export default async function InterceptedOrderPage({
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
