export { channelOf, emitClientFunnelEvent } from './client-funnel-events'
export type {
  AppointmentCreatedPayload,
  ClientFunnelEventName,
  ClientInviteIssuedPayload,
  ClientProfileCompletedPayload,
  ClientSignedInPayload,
} from './client-funnel-events'
export { resolveGate, runProductGate } from './product-gate'
export type { ProductGateFields, ProductGateResult } from './product-gate'
export { logProductTelemetry } from './product-telemetry'
export type {
  ProductAutocontributedPayload,
  ProductContributionDeferredPayload,
  ProductLookupPayload,
  ProductSearchPayload,
  ProductTelemetryName,
} from './product-telemetry'
