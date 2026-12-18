import { CEST_NCM } from '@/features/catalog/core/cest-table'

/**
 * @remarks The CEST of an NCM when the CONFAZ table leaves no doubt: the NCM is
 * listed by its full 8 digits under exactly one CEST, and no broader position
 * of it appears under another one. Otherwise null, and the CEST stays manual.
 */
export function cestForNcm(
  ncm: string | null,
  table: Readonly<Record<string, readonly string[]>> = CEST_NCM,
): string | null {
  if (!ncm || !/^\d{8}$/.test(ncm)) return null
  const matches = Object.entries(table).filter(([, prefixes]) =>
    prefixes.some((prefix) => ncm.startsWith(prefix)),
  )
  const [only] = matches
  if (matches.length !== 1 || !only) return null
  return only[1].includes(ncm) ? only[0] : null
}
