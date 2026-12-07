import { type Capability, hasCapability } from '@/domain/billing/capabilities'
import { getCurrentTier } from '@/shared/org/billing-read'
import 'server-only'

export async function isCapabilityLocked(orgId: string, capability: Capability): Promise<boolean> {
  const tier = await getCurrentTier(orgId)
  return !hasCapability(tier, capability)
}
