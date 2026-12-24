import type { SupabaseClient } from '@supabase/supabase-js'

/** One row of `public.fiscal_difal_rates`: a UF's rates for a validity window. */
export interface DifalRateRow {
  readonly uf: string
  readonly internal_rate: number | string
  readonly fcp_rate: number | string
  readonly base_rule: 'single' | 'double'
  readonly valid_from: string | null
  readonly valid_to: string | null
  readonly verified: boolean
}

/** The destination UF's rates at the issue date, released only when verified. */
export interface DestinationRate {
  readonly state: string
  readonly internalRate: number
  readonly fcpRate: number
  readonly verified: boolean
}

/** Picks the row of `state` whose window holds `date` (YYYY-MM-DD, end exclusive). */
export function difalRateAt(
  rows: readonly DifalRateRow[],
  state: string,
  date: string,
): DestinationRate | null {
  const row = rows.find(
    (entry) =>
      entry.uf === state &&
      (entry.valid_from === null || entry.valid_from <= date) &&
      (entry.valid_to === null || date < entry.valid_to),
  )
  if (!row) return null
  return {
    state,
    internalRate: Number(row.internal_rate),
    fcpRate: Number(row.fcp_rate),
    verified: row.verified && row.base_rule === 'single',
  }
}

export interface DifalAmounts {
  readonly baseCents: number
  readonly destinationCents: number
  readonly fcpCents: number
  readonly originCents: 0
}

/**
 * DIFAL on a sale to a non-contributor (EC 87/2015, LC 190/2022): base única
 * (Convênio ICMS 236/2021, cláusula 2ª, § 1º), the destination UF takes the
 * whole difference between its internal rate and the interstate rate plus its
 * poverty fund, and the origin UF takes nothing.
 */
export function difalAmounts(
  baseCents: number,
  rates: {
    readonly internalRate: number
    readonly interstateRate: number
    readonly fcpRate: number
  },
): DifalAmounts {
  const difference = Math.max(rates.internalRate - rates.interstateRate, 0)
  return {
    baseCents,
    destinationCents: Math.round((baseCents * difference) / 100),
    fcpCents: Math.round((baseCents * rates.fcpRate) / 100),
    originCents: 0,
  }
}

export async function loadDestinationRate(
  service: SupabaseClient,
  state: string,
  issuedAt: Date,
): Promise<DestinationRate | null> {
  const { data, error } = await service
    .from('fiscal_difal_rates')
    .select('uf, internal_rate, fcp_rate, base_rule, valid_from, valid_to, verified')
    .eq('uf', state)
  if (error) throw new Error(error.message)
  return difalRateAt(data ?? [], state, issueDate(issuedAt))
}

/** Calendar date of the issue in Brasília time, the date the state laws count from. */
export function issueDate(issuedAt: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(issuedAt)
}
