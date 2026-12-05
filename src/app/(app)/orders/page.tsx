import { connection } from 'next/server'
import { OrdersListSection } from './orders-list-section'

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>
}) {
  await connection()
  return <OrdersListSection params={await searchParams} />
}
