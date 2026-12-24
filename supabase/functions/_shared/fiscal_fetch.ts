import { type Certificate, createDenoFetch, createRelayFetch, type Fetch } from '@cbrl/dfe'

export const RELAY_HOSTS: ReadonlySet<string> = new Set([
  'www1.nfe.fazenda.gov.br',
  'www.nfe.fazenda.gov.br',
  'hom1.nfe.fazenda.gov.br',
  'www.sefazvirtual.fazenda.gov.br',
  'hom.sefazvirtual.fazenda.gov.br',
  'sefin.nfse.gov.br',
  'sefin.producaorestrita.nfse.gov.br',
  'adn.nfse.gov.br',
  'adn.producaorestrita.nfse.gov.br',
])

export interface RelayConfig {
  readonly url: string
  readonly token: string
}

export function relayConfig(read: (name: string) => string | undefined): RelayConfig | null {
  const url = read('FISCAL_RELAY_URL')?.trim()
  const token = read('FISCAL_RELAY_TOKEN')?.trim()
  if (!url || !token) return null
  return { url, token }
}

export type ClosableFetch = Fetch & { close(): void }

export function createFiscalFetch(
  certificate: Certificate,
  relay: RelayConfig | null,
  direct: ClosableFetch = createDenoFetch(certificate),
  relayed: ClosableFetch | null = relay
    ? createRelayFetch({ relayUrl: relay.url, token: relay.token, certificate })
    : null,
): ClosableFetch {
  if (!relayed) return direct
  return Object.assign(
    (input: string, init: RequestInit) =>
      RELAY_HOSTS.has(new URL(input).host) ? relayed(input, init) : direct(input, init),
    {
      close: () => {
        direct.close()
        relayed.close()
      },
    },
  )
}
