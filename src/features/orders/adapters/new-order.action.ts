'use server'

import { loadOrderDetail } from './load-order-detail'

export async function loadNewOrderAction() {
  return loadOrderDetail(null)
}
