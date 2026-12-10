import { logger } from '@cbrl/log'
import 'server-only'

export type PiiAuditName = 'pii_erasure_requested' | 'pii_anonymized' | 'pii_rectified'

export type PiiAuditPayload = {
  readonly orgId: string | null
  readonly subjectRef: string
  readonly scope: 'account' | 'org'
  readonly requestedBy?: string
  readonly fieldsChanged?: readonly string[]
}

const FORBIDDEN_VALUE_MARKERS = /@|\d{6,}/

/**
 * @remarks Records an LGPD audit signal as a structured log line. Field names
 * that look like values are dropped, so the line never carries PII.
 */
export function logPiiAudit(event: PiiAuditName, payload: PiiAuditPayload): void {
  const fieldsChanged = (payload.fieldsChanged ?? []).filter(
    (name) => !FORBIDDEN_VALUE_MARKERS.test(name),
  )
  logger.info('pii audit', {
    scope: 'logPiiAudit',
    event,
    orgId: payload.orgId,
    subjectRef: payload.subjectRef,
    subjectScope: payload.scope,
    requestedBy: payload.requestedBy ?? null,
    fieldsChanged,
  })
}
