import { anonDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

/** @remarks
 * Whether the unit's Free online-booking limit is used up for the month. When
 * it is, the try is counted for the owner (no customer data).
 */
export async function closeIfSelfBookingQuotaReached(
  orgId: string,
  unitId: string,
): Promise<boolean> {
  const db = await anonDb()
  const [status] = must(await db.rpc('self_booking_status', { p_org_id: orgId, p_unit_id: unitId }))
  if (!status?.quota_reached) return false
  must(await db.rpc('record_self_booking_blocked', { p_org_id: orgId, p_unit_id: unitId }))
  return true
}
