import { logger } from '@cbrl/log'
import 'server-only'

export type PiiEventName = 'pii_erasure_requested' | 'pii_anonymized' | 'pii_rectified'

export type PiiEventPayload = {
  readonly orgId: string | null
  readonly subjectRef: string
  readonly scope: 'account'
  readonly requestedBy?: string
  readonly fieldsChanged?: readonly string[]
}

const FORBIDDEN_VALUE_MARKERS = /@|\d{6,}/

/**
 * @remarks Records an LGPD audit signal as a structured log line (no table
 * since the event store was removed). Field names that look like values are
 * dropped, so the line never carries PII.
 */
export function emitPiiEvent(event: PiiEventName, payload: PiiEventPayload): Promise<void> {
  const fieldsChanged = (payload.fieldsChanged ?? []).filter(
    (name) => !FORBIDDEN_VALUE_MARKERS.test(name),
  )
  logger.info('pii event', {
    scope: 'emitPiiEvent',
    event,
    orgId: payload.orgId,
    subjectRef: payload.subjectRef,
    subjectScope: payload.scope,
    requestedBy: payload.requestedBy ?? null,
    fieldsChanged,
  })
  return Promise.resolve()
}
