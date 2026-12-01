import { Commission, liquidationStatusOf } from '@/domain/types/commission'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, isoOrNull } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeCommission = Schema.decodeUnknownSync(Commission)

export function commissionFromRow(row: Tables<'commissions'>): Commission {
  return decodeCommission({
    id: row.id,
    orgId: row.org_id,
    orderId: row.order_id,
    orderItemId: row.order_item_id,
    attributedUserId: row.attributed_user_id,
    attributedMemberName: row.attributed_member_name,
    itemKind: row.item_kind,
    itemName: row.item_name,
    itemTotalCents: row.item_total_cents,
    commissionKind: row.commission_kind,
    commissionValue: row.commission_value,
    amountCents: row.amount_cents,
    liquidationStatus: row.liquidation_status,
    paidAt: isoOrNull(row.paid_at),
    paymentProof: row.payment_proof,
    createdAt: iso(row.created_at),
  })
}

export function commissionToRow(commission: Commission): TablesInsert<'commissions'> {
  const status = liquidationStatusOf(commission)
  return {
    org_id: commission.orgId,
    id: commission.id,
    order_id: commission.orderId,
    order_item_id: commission.orderItemId,
    attributed_user_id: commission.attributedUserId,
    attributed_member_name: commission.attributedMemberName,
    item_kind: commission.itemKind,
    item_name: commission.itemName,
    item_total_cents: commission.itemTotalCents,
    commission_kind: commission.commissionKind,
    commission_value: commission.commissionValue,
    amount_cents: commission.amountCents,
    liquidation_status: status,
    paid_at: status === 'pago' ? (commission.paidAt ?? null) : null,
    payment_proof: commission.paymentProof ?? null,
    created_at: commission.createdAt,
  }
}
