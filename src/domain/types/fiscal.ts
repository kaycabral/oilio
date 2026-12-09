import { z } from 'zod'

export const NFCE_ENVIRONMENTS = ['homologation', 'production'] as const
export const NfceEnvironment = z.enum(NFCE_ENVIRONMENTS)
export type NfceEnvironment = z.infer<typeof NfceEnvironment>

export const NFCE_CSOSN = ['102', '103', '300', '400'] as const
export const NfceCsosn = z.enum(NFCE_CSOSN)
export type NfceCsosn = z.infer<typeof NfceCsosn>

export const NfceSettings = z.object({
  unitId: z.string(),
  enabled: z.boolean(),
  environment: NfceEnvironment,
  stateRegistration: z.string().nullable(),
  cityIbgeCode: z.string().nullable(),
  series: z.number().int().min(0).max(999),
  nextNumber: z.number().int().min(1),
  cscId: z.string().nullable(),
  certificateCnpj: z.string().nullable(),
  certificateNotAfter: z.string().nullable(),
  defaultCfop: z.string(),
  defaultCsosn: NfceCsosn,
  defaultPisCofinsCst: z.string(),
})
export type NfceSettings = z.infer<typeof NfceSettings>

export const FISCAL_DOCUMENT_STATUSES = [
  'pending',
  'authorized',
  'rejected',
  'denied',
  'cancelled',
] as const
export const FiscalDocumentStatus = z.enum(FISCAL_DOCUMENT_STATUSES)
export type FiscalDocumentStatus = z.infer<typeof FiscalDocumentStatus>

export const FiscalDocument = z.object({
  id: z.string(),
  orderId: z.string(),
  environment: NfceEnvironment,
  series: z.number().int(),
  number: z.number().int(),
  status: FiscalDocumentStatus,
  accessKey: z.string().nullable(),
  statusCode: z.number().int().nullable(),
  statusMessage: z.string().nullable(),
  protocol: z.string().nullable(),
  authorizedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  totalCents: z.number().int().nullable(),
  createdAt: z.string(),
})
export type FiscalDocument = z.infer<typeof FiscalDocument>

export const CERTIFICATE_RENEWAL_NOTICE_DAYS = 30

export function certificateExpiresSoon(notAfter: string | null, now: Date): boolean {
  if (!notAfter) return false
  const remaining = new Date(notAfter).getTime() - now.getTime()
  return remaining < CERTIFICATE_RENEWAL_NOTICE_DAYS * 24 * 60 * 60 * 1000
}

const AM_STATE_CODE = '13'

function isValidAmazonasRegistration(registration: string): boolean {
  if (!/^\d{9}$/.test(registration)) return false
  const sum = [...registration.slice(0, 8)].reduce(
    (total, digit, index) => total + Number(digit) * (9 - index),
    0,
  )
  return amazonasCheckDigit(sum) === Number(registration[8])
}

function amazonasCheckDigit(sum: number): number {
  if (sum < 11) return 11 - sum
  const remainder = sum % 11
  return remainder <= 1 ? 0 : 11 - remainder
}

export function isValidStateRegistration(registration: string, cityIbgeCode: string): boolean {
  if (cityIbgeCode.startsWith(AM_STATE_CODE)) return isValidAmazonasRegistration(registration)
  return /^\d{2,14}$/.test(registration)
}

export function formatAccessKey(key: string): string {
  return key.replace(/(\d{4})(?=\d)/g, '$1 ')
}
