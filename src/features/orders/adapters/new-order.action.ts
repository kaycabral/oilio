'use server'

import { loadOrderDetail } from './load-order-detail'

/** Data of a blank sale, for the dialog opened from the sidebar "+" over any page. */
export async function loadNewOrderAction() {
  return loadOrderDetail(null)
}
