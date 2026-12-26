import { isCatalogProduct, isCatalogService, type Customer, type Order } from '@/domain'
import {
  loadOrderNfce,
  loadSaleCustomer,
  loadScaleLayout,
} from '@/features/fiscal/adapters/load-nfce'
import { loadOrderNfe } from '@/features/fiscal/adapters/load-nfe'
import { loadOrderNfse } from '@/features/fiscal/adapters/load-nfse'
import { loadCoveringSubscription } from '@/features/orders/adapters/covering-subscription'
import {
  loadCommissionsForOrder,
  loadOrderById,
} from '@/features/orders/adapters/order-financial-read'
import {
  googleReviewRequest,
  type GoogleReviewRequest,
} from '@/features/orders/core/google-review-request'
import { canPerformServices } from '@/features/orders/core/order-helpers'
import type { OrderDetailProps } from '@/features/orders/ui/OrderDialog'
import { getSessionUser } from '@/shared/auth/session'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { getCustomerById, listActiveCustomersInUnit } from '@/shared/org/customer-read'
import {
  listMemberOperationStatuses,
  listMemberServiceCommissions,
} from '@/shared/org/member-operation-read'
import {
  canVoidSales,
  getActiveOrgContext,
  hasMembershipCapability,
  listOrgMembers,
} from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { getUnitById, getUnitGoogleReviewUrl } from '@/shared/org/unit-read'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { redirect } from 'next/navigation'
import 'server-only'

async function loadOrderFiscal(orgId: string, unitId: string, order: Order) {
  const orderId = order.id
  const [nfce, nfse, nfe, unit, customer] = await Promise.all([
    loadOrderNfce(orgId, unitId, orderId),
    loadOrderNfse(orgId, unitId, orderId),
    loadOrderNfe(orgId, unitId, orderId),
    getUnitById(orgId, unitId),
    loadSaleCustomer(orgId, unitId, order.customerId),
  ])
  return {
    ...nfce,
    unitId,
    customer,
    unitState: unit?.address.state ?? null,
    timeZone: unit?.timezone ?? 'America/Sao_Paulo',
    nfse,
    nfe,
  }
}

export async function loadSubscriptionCoverage(
  orgId: string,
  customerId: string | null,
): Promise<{ remaining: number | null } | null> {
  if (!customerId) return null
  const activeSub = await loadCoveringSubscription(orgId, customerId)
  if (!activeSub) return null
  return {
    remaining:
      activeSub.plan.usageLimit.kind === 'count'
        ? Math.max(0, activeSub.plan.usageLimit.quantity - activeSub.currentPeriod.consumed)
        : null,
  }
}

async function loadGoogleReview(
  orgId: string,
  unitId: string,
  customer: Customer | null,
): Promise<GoogleReviewRequest | null> {
  const reviewUrl = await getUnitGoogleReviewUrl(orgId, unitId)
  if (!reviewUrl) return null
  const org = await getOrg(orgId)
  return googleReviewRequest({
    reviewUrl,
    businessName: org?.name ?? '',
    customerName: customer?.name ?? null,
    customerMobile: customer?.mobile ?? null,
  })
}

/** @remarks `orderId: null` loads an empty sale in the active unit (created only when saved). */
export async function loadOrderDetail(orderId: string | null): Promise<OrderDetailProps | null> {
  if (!isSupabaseConfigured()) redirect('/')

  const session = await getSessionUser()
  if (!session) redirect('/login')

  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) redirect('/onboarding')
  const orgId = ctx.membership.orgId

  let order: Order | null = null
  let unitId: string
  if (orderId) {
    order = await loadOrderById(orgId, orderId)
    if (!order) return null
    unitId = order.unitId
  } else {
    const { activeUnitId } = await resolveActiveUnit(ctx.membership)
    if (!activeUnitId) return null
    unitId = activeUnitId
  }
  const editable = order === null || order.status === 'open'
  const customerId = order?.customerId ?? null

  const [
    customer,
    catalogItems,
    orgMembers,
    commissions,
    subscriptionCoverage,
    customers,
    nfce,
    scaleLayout,
    operationStatuses,
    memberCommissions,
  ] = await Promise.all([
    customerId ? getCustomerById(orgId, customerId) : Promise.resolve(null),
    listCatalogItems(orgId, { activeOnly: true, unitIds: [unitId] }),
    listOrgMembers(orgId),
    order?.status === 'closed' ? loadCommissionsForOrder(orgId, order.id) : Promise.resolve([]),
    loadSubscriptionCoverage(orgId, customerId),
    editable ? listActiveCustomersInUnit(orgId, unitId) : Promise.resolve([]),
    order?.status === 'closed' ? loadOrderFiscal(orgId, unitId, order) : Promise.resolve(null),
    loadScaleLayout(orgId, unitId),
    listMemberOperationStatuses(orgId),
    editable ? listMemberServiceCommissions(orgId) : Promise.resolve([]),
  ])

  const members = orgMembers.filter(
    (m) => m.accessKind === 'owner' || m.accessUnitIds === null || m.accessUnitIds.includes(unitId),
  )
  const statusByUserId = new Map(operationStatuses.map((s) => [s.userId, s.operationalStatus]))
  const serviceMembers = members.filter((m) =>
    canPerformServices(m.accessKind, statusByUserId.get(m.userId)),
  )

  return {
    order,
    customer,
    services: catalogItems.filter(isCatalogService),
    products: catalogItems.filter(isCatalogProduct),
    members,
    serviceMembers,
    currentUserId: session.uid,
    commissions,
    memberCommissions,
    subscriptionCoverage,
    canCancel: canVoidSales(ctx.membership),
    canCharge: hasMembershipCapability(ctx.membership, 'canCharge'),
    customers,
    canRegisterCustomer: hasMembershipCapability(ctx.membership, 'canManageCustomers'),
    nfce,
    scaleLayout,
    googleReview:
      order?.status === 'closed' ? await loadGoogleReview(orgId, unitId, customer) : null,
  }
}
