export const ICMS_ST_CSOSN = ['201', '202', '203', '500'] as const
export const ICMS_ST_CST = ['10', '30', '60', '70'] as const

const ST_CODES: ReadonlySet<string> = new Set([...ICMS_ST_CSOSN, ...ICMS_ST_CST])

/** @remarks CSOSN or CST that carries ICMS-ST: SEFAZ rejects (806) such an item without its CEST. */
export function isIcmsStCode(code: string | null | undefined): boolean {
  return code != null && ST_CODES.has(code)
}

export function isCest(value: string | null | undefined): boolean {
  return value != null && /^\d{7}$/.test(value)
}

/** @remarks The ICMS-ST invariant shared by every catalog write and the database CHECK. */
export function icmsStCestError(
  icmsCode: string | null | undefined,
  cest: string | null | undefined,
): string | null {
  if (!isIcmsStCode(icmsCode) || isCest(cest)) return null
  const label = icmsCode?.length === 3 ? 'CSOSN' : 'CST'
  return `Produto com substituição tributária (${label} ${icmsCode ?? ''}) precisa do CEST de 7 dígitos.`
}
