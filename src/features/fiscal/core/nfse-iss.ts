import { z } from 'zod'

export const IssRateLookup = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('found'),
    agreement: z.boolean().nullable(),
    rates: z.array(
      z.object({ municipalCode: z.string(), description: z.string(), rate: z.number() }),
    ),
  }),
  z.object({ status: z.literal('not_found'), agreement: z.boolean().nullable() }),
  z.object({ status: z.literal('unavailable') }),
])

export type IssRateLookup = z.infer<typeof IssRateLookup>

export type IssSuggestion = { rate: number | null; text: string }

const MANUAL = 'Informe a alíquota do ISS manualmente.'

function percent(rate: number): string {
  return `${rate.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}

/** @remarks What the ISS field suggests from the national NFS-e base; `null` when there is nothing to say. */
export function issSuggestion(lookup: IssRateLookup | null): IssSuggestion | null {
  if (!lookup || lookup.status === 'unavailable') return null
  if (lookup.status === 'not_found') {
    return {
      rate: null,
      text:
        lookup.agreement === false
          ? `O município não aderiu à NFS-e Nacional. ${MANUAL}`
          : `O município não informou alíquota para este serviço na NFS-e Nacional. ${MANUAL}`,
    }
  }
  const valid = lookup.rates.filter((entry) => entry.rate >= 0 && entry.rate <= 5)
  const distinct = [...new Set(valid.map((entry) => entry.rate))]
  if (distinct.length === 1) {
    return {
      rate: distinct[0] ?? null,
      text: `O município informa ISS de ${percent(distinct[0] ?? 0)} para este serviço na NFS-e Nacional.`,
    }
  }
  if (distinct.length === 0) return { rate: null, text: MANUAL }
  const options = valid.map((entry) => `${percent(entry.rate)} (${entry.description})`).join('; ')
  return {
    rate: null,
    text: `O município tem mais de uma alíquota para este serviço: ${options}. Confira a sua.`,
  }
}

/** @remarks Whether the settings can ask for the rate: a 7-digit municipality, a 6-digit cTribNac and a certificate. */
export function canLookUpIss(input: {
  cityIbgeCode: string
  nationalCode: string
  hasCertificate: boolean
}): boolean {
  return (
    input.hasCertificate &&
    /^\d{7}$/.test(input.cityIbgeCode) &&
    /^\d{6}$/.test(input.nationalCode.replace(/\D/g, ''))
  )
}
