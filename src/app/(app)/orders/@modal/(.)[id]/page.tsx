import { connection } from 'next/server'
import { OrderDialogPage, type OrderDialogSearchParams } from '../../order-dialog-page'

/** @remarks Also intercepts `/orders/new`: one interception route for both keeps the dev server from resolving `new` as an order id (#363). */
export default async function InterceptedOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<OrderDialogSearchParams>
}) {
  await connection()
  const { id } = await params
  return id === 'new' ? (
    <OrderDialogPage orderId={null} searchParams={{}} />
  ) : (
    <OrderDialogPage orderId={id} searchParams={await searchParams} />
  )
}
