import { PG_PROGRAM_LIMIT_EXCEEDED, SQLSTATE_CODES, sqlStateOf } from '@/shared/db/errors'

export type ErrorCategory =
  'conflict' | 'integrity' | 'forbidden' | 'quota' | 'validation' | 'unknown'

export const INSUFFICIENT_PRIVILEGE = SQLSTATE_CODES.insufficientPrivilege

export function classifyError(defect: unknown): ErrorCategory {
  switch (sqlStateOf(defect)) {
    case SQLSTATE_CODES.uniqueViolation:
      return 'conflict'
    case SQLSTATE_CODES.foreignKeyViolation:
    case SQLSTATE_CODES.checkViolation:
    case SQLSTATE_CODES.exclusionViolation:
      return 'integrity'
    case SQLSTATE_CODES.insufficientPrivilege:
      return 'forbidden'
    case PG_PROGRAM_LIMIT_EXCEEDED:
      return 'quota'
    default:
      return 'unknown'
  }
}
