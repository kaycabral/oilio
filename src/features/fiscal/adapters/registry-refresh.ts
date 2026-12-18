import { invokeFiscalFunction } from '@/features/fiscal/adapters/invoke-fiscal-function'
import { after } from 'next/server'
import 'server-only'

/** @remarks Asks the SEFAZ for the unit's registry after the response; a failure only means the next open tries again. */
export function refreshRegistryInBackground(orgId: string, unitId: string): void {
  after(async () => {
    await invokeFiscalFunction('nfce', { action: 'registry', orgId, unitId })
  })
}

/** @remarks A company's registry looked up with the unit's own certificate; null when unknown or unavailable. */
export async function lookupCompanyRegistry(
  orgId: string,
  unitId: string,
  target: { cnpj: string; state: string },
): Promise<unknown> {
  const outcome = await invokeFiscalFunction('nfce', {
    action: 'company_registry',
    orgId,
    unitId,
    ...target,
  })
  return outcome.ok ? (outcome.lookup ?? null) : null
}
