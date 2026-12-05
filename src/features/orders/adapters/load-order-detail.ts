import { isCatalogProduct, isCatalogService, isOrderEditable } from '@/domain'
import {
  loadActiveSubscriptionForCustomer,
  loadCommissionsForOrder,
  loadOrderById,
} from '@/features/orders/adapters/order-financial-read'
import type { OrderDetailProps } from '@/features/orders/ui/OrderDetail'
import { getSessionUser } from '@/shared/auth/session'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { getCustomerById, listActiveCustomersInUnit } from '@/shared/org/customer-read'
import {
  getActiveOrgContext,
  hasMembershipCapability,
  listOrgMembers,
} from '@/shared/org/membership'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { notFound, redirect } from 'next/navigation'
import 'server-only'

export async function loadOrderDetailPage(orderId: string): Promise<OrderDetailProps> {
  if (!isSupabaseConfigured()) redirect('/')

  const session = await getSessionUser()
  if (!session) redirect('/login')

  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) redirect('/onboarding')

  const order = await loadOrderById(ctx.membership.orgId, orderId)
  if (!order) notFound()

  const [customer, allCatalogItems, orgMembers, commissions, activeSub] = await Promise.all([
    order.customerId
      ? getCustomerById(ctx.membership.orgId, order.customerId)
      : Promise.resolve(null),
    listCatalogItems(ctx.membership.orgId, { activeOnly: true }),
    listOrgMembers(ctx.membership.orgId),
    order.status === 'closed'
      ? loadCommissionsForOrder(ctx.membership.orgId, orderId)
      : Promise.resolve([]),
    order.customerId
      ? loadActiveSubscriptionForCustomer(ctx.membership.orgId, order.customerId)
      : Promise.resolve(null),
  ])

  const catalogItems = allCatalogItems.filter((item) => item.unitIds.includes(order.unitId))
  const members = orgMembers.filter(
    (m) => m.role === 'owner' || m.accessUnitIds === null || m.accessUnitIds.includes(order.unitId),
  )
  const services = catalogItems.filter(isCatalogService)
  const products = catalogItems.filter(isCatalogProduct)

  const customers = isOrderEditable(order)
    ? await listActiveCustomersInUnit(ctx.membership.orgId, order.unitId)
    : []
  const canRegisterCustomer = hasMembershipCapability(ctx.membership, 'canManageCustomers')

  const subscriptionCoverage = activeSub
    ? {
        remaining:
          activeSub.plan.usageLimit.kind === 'count'
            ? Math.max(0, activeSub.plan.usageLimit.quantity - activeSub.currentPeriod.consumed)
            : null,
      }
    : null

  const canCancel = ctx.membership.permissions.canViewFinancials
  const canCharge = hasMembershipCapability(ctx.membership, 'canCharge')

  return {
    order,
    customer,
    services,
    products,
    members,
    currentUserId: session.uid,
    commissions,
    subscriptionCoverage,
    canCancel,
    canCharge,
    customers,
    canRegisterCustomer,
  }
}
