import {
  isInsufficientPrivilege,
  isUniqueViolation,
  PG_CHECK_VIOLATION,
  PG_FOREIGN_KEY_VIOLATION,
  PG_INSUFFICIENT_PRIVILEGE,
  PG_UNIQUE_VIOLATION,
} from '@cbrl/supabase'

export { isInsufficientPrivilege, isUniqueViolation }

export const PG_EXCLUSION_VIOLATION = '23P01'
export const PG_PROGRAM_LIMIT_EXCEEDED = '54000'

export const CUSTOMERS_ORG_MOBILE_UNIQUE = 'customers_org_mobile_unique'
export const CUSTOMERS_ORG_TAX_ID_UNIQUE = 'customers_org_tax_id_unique'

const SQLSTATE = /^[0-9A-Z]{5}$/

/** @remarks
 * The SQLSTATE of a Data API (PostgREST) error, following `cause` chains so
 * a wrapper never shadows the database code. `null` when there is none.
 */
export function sqlStateOf(error: unknown): string | null {
  let current: unknown = error
  for (let depth = 0; depth < 5 && current !== null && typeof current === 'object'; depth++) {
    if ('code' in current && typeof current.code === 'string' && SQLSTATE.test(current.code)) {
      return current.code
    }
    current = 'cause' in current ? current.cause : null
  }
  return null
}

export function isForeignKeyViolation(error: unknown): boolean {
  return sqlStateOf(error) === PG_FOREIGN_KEY_VIOLATION
}

export const SQLSTATE_CODES = {
  uniqueViolation: PG_UNIQUE_VIOLATION,
  foreignKeyViolation: PG_FOREIGN_KEY_VIOLATION,
  checkViolation: PG_CHECK_VIOLATION,
  exclusionViolation: PG_EXCLUSION_VIOLATION,
  insufficientPrivilege: PG_INSUFFICIENT_PRIVILEGE,
} as const

/** @remarks The database refused a write past a Free limit (`54000`). */
export function isFreeQuotaRefusal(error: unknown): boolean {
  return sqlStateOf(error) === PG_PROGRAM_LIMIT_EXCEEDED
}
