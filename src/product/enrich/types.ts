export interface Observation {
  readonly source: string
  readonly found: boolean
  readonly name: string | null
  readonly brand: string | null
  readonly category: string | null
  readonly ncm: string | null
  readonly photoUrl: string | null
  readonly url: string | null
}

export type FetchText = (url: string) => Promise<string | null>

export class SourceUnavailableError extends Error {
  constructor(readonly url: string) {
    super(`source unavailable: ${url}`)
    this.name = 'SourceUnavailableError'
  }
}

export interface ObservationSource {
  readonly id: string
  readonly weight: number
  readonly group?: string
  observe(ean: string, fetchText: FetchText): Promise<Observation>
}

export interface Consensus {
  readonly name: string
  readonly brand: string | null
  readonly ncm: string | null
  readonly category: string | null
  readonly photoUrl: string | null
  readonly score: number
  readonly leftovers: readonly string[]
}
