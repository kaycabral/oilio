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

export const ICMS_CODES = [
  '101',
  '102',
  '103',
  '201',
  '202',
  '203',
  '300',
  '400',
  '500',
  '900',
  '00',
  '10',
  '20',
  '30',
  '40',
  '41',
  '50',
  '51',
  '60',
  '70',
  '90',
] as const

const VALID_CODES: ReadonlySet<string> = new Set(ICMS_CODES)

/** @remarks A known CSOSN or CST; the database CHECK accepts the same list. */
export function icmsCodeError(icmsCode: string | null | undefined): string | null {
  if (icmsCode == null || icmsCode === '' || VALID_CODES.has(icmsCode)) return null
  return `CSOSN/CST do ICMS ${icmsCode} não existe.`
}

/** @remarks CFOP 5405 (ICMS-ST already paid) only fits an ST code; the database CHECK mirrors it. */
export function cfopIcmsError(
  cfop: string | null | undefined,
  icmsCode: string | null | undefined,
): string | null {
  if (cfop !== '5405' || isIcmsStCode(icmsCode)) return null
  return 'CFOP 5405 é de substituição tributária: use CSOSN 500 ou CST 60.'
}
