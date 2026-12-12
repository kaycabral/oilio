import type { NfceClient } from '@cbrl/dfe'

export type CancelOutcome =
  | { readonly status: 'cancelled'; readonly protocol: string; readonly xml: string | undefined }
  | { readonly status: 'rejected'; readonly code: number; readonly message: string }

/**
 * Cancels an invoice, recovering a cancellation SEFAZ already registered: when
 * an earlier answer was lost, SEFAZ rejects the repeated event (or the call
 * fails), and the protocol query still returns the registered event.
 */
export async function cancelInvoice(
  client: NfceClient,
  input: { readonly accessKey: string; readonly protocol: string; readonly reason: string },
): Promise<CancelOutcome> {
  let failure: unknown
  try {
    const result = await client.cancel(input)
    if (result.status === 'cancelled' && result.protocol) {
      return { status: 'cancelled', protocol: result.protocol, xml: result.xml }
    }
    const registered = await registeredCancellation(client, input.accessKey)
    return registered ?? { status: 'rejected', code: result.code, message: result.message }
  } catch (error) {
    failure = error
  }
  const registered = await registeredCancellation(client, input.accessKey).catch(() => null)
  if (registered) return registered
  throw failure
}

async function registeredCancellation(
  client: NfceClient,
  accessKey: string,
): Promise<CancelOutcome | null> {
  const { cancellation } = await client.query(accessKey)
  return cancellation ? { status: 'cancelled', ...cancellation } : null
}
