import type { ProductFiscal } from '@/domain'
import { icmsStCestError } from '@/domain/utils/icms-cest'
import { z } from 'zod'

export type TaxClassification = {
  ncm: string | null
  cfop: string | null
  icmsCode: string | null
  cest: string | null
}

export type ClassificationChange = { from: TaxClassification; to: TaxClassification }

export type ClassificationPeers = ClassificationChange & { count: number; exceptId: string }

export function classificationOf(item: {
  ncm?: string | null
  cest?: string | null
  fiscal?: ProductFiscal | null
}): TaxClassification {
  return {
    ncm: item.ncm ?? null,
    cfop: item.fiscal?.cfop ?? null,
    icmsCode: item.fiscal?.icms?.code ?? null,
    cest: item.cest ?? null,
  }
}

function same(a: TaxClassification, b: TaxClassification): boolean {
  return a.ncm === b.ncm && a.cfop === b.cfop && a.icmsCode === b.icmsCode && a.cest === b.cest
}

/** @remarks A change worth offering to the peers: both sides have an NCM and the codes differ. */
export function classificationChange(
  before: TaxClassification,
  after: TaxClassification,
): ClassificationChange | null {
  if (before.ncm === null || after.ncm === null || same(before, after)) return null
  return { from: before, to: after }
}

const code = (pattern: RegExp) =>
  z
    .string()
    .regex(pattern)
    .nullish()
    .transform((v) => v ?? null)

const Side = z.object({
  ncm: z.string().regex(/^\d{8}$/),
  cfop: code(/^\d{4}$/),
  icmsCode: code(/^\d{2,3}$/),
  cest: code(/^\d{7}$/),
})

/** @remarks Decodes the confirm form; the target obeys the ICMS-ST/CEST invariant. */
export function parseClassificationChange(
  from: unknown,
  to: unknown,
): ClassificationChange | string {
  const parsedFrom = Side.safeParse(from)
  const parsedTo = Side.safeParse(to)
  if (!parsedFrom.success || !parsedTo.success) return 'Classificação fiscal inválida.'
  const stError = icmsStCestError(parsedTo.data.icmsCode, parsedTo.data.cest)
  if (stError) return stError
  return { from: parsedFrom.data, to: parsedTo.data }
}

export function formatNcm(ncm: string | null): string {
  if (!ncm || ncm.length !== 8) return ncm ?? '—'
  return `${ncm.slice(0, 4)}.${ncm.slice(4, 6)}.${ncm.slice(6)}`
}

export function describeClassification(value: TaxClassification): string {
  return `NCM ${formatNcm(value.ncm)} · CFOP ${value.cfop ?? '—'} · CST/CSOSN ${value.icmsCode ?? '—'} · CEST ${value.cest ?? '—'}`
}

export function peersPrompt(count: number, ncm: string | null): string {
  const others = count === 1 ? 'Outro produto tem' : `Outros ${count} produtos têm`
  return `${others} o NCM ${formatNcm(ncm)} com a mesma tributação anterior. Aplicar a mesma classificação?`
}

export function peersAppliedMessage(count: number): string {
  if (count === 0) return 'Nenhum produto mudou: eles já tinham sido alterados.'
  return count === 1 ? '1 produto atualizado.' : `${count} produtos atualizados.`
}
