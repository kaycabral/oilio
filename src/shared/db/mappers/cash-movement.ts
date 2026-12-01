import { CashMovement } from '@/domain/types/cash-movement'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso } from '@/shared/db/mappers/json'
import { Schema } from 'effect'

const decodeCashMovement = Schema.decodeUnknownSync(CashMovement)

export function cashMovementFromRow(row: Tables<'cash_movements'>): CashMovement {
  return decodeCashMovement({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    kind: row.kind,
    direction: row.direction,
    amountCents: row.amount_cents,
    paymentMethod: row.payment_method,
    description: row.description,
    orderId: row.order_id,
    expenseCategoryId: row.expense_category_id,
    recordedByUid: row.recorded_by_uid,
    createdAt: iso(row.created_at),
  })
}

export function cashMovementToRow(movement: CashMovement): TablesInsert<'cash_movements'> {
  return {
    org_id: movement.orgId,
    id: movement.id,
    unit_id: movement.unitId,
    kind: movement.kind,
    direction: movement.direction,
    amount_cents: movement.amountCents,
    payment_method:
      movement.kind === 'sale' || movement.kind === 'sale_reversal' ? movement.paymentMethod : null,
    order_id: movement.orderId,
    expense_category_id: movement.expenseCategoryId,
    description: movement.description,
    recorded_by_uid: movement.recordedByUid,
    created_at: movement.createdAt,
  }
}
