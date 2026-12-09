import { isValidStateRegistrationFor, stateOfIbgeCity } from '@/domain/utils/state-registration'
import { z } from 'zod'

export const NFCE_ENVIRONMENTS = ['homologation', 'production'] as const
export const NfceEnvironment = z.enum(NFCE_ENVIRONMENTS)
export type NfceEnvironment = z.infer<typeof NfceEnvironment>

export const NFCE_CSOSN = ['101', '102', '103', '300', '400', '500', '900'] as const
export const NfceCsosn = z.enum(NFCE_CSOSN)
export type NfceCsosn = z.infer<typeof NfceCsosn>

export const NFCE_ICMS_CST = ['00', '20', '40', '41', '50', '60', '90'] as const
export const NfceIcmsCst = z.enum(NFCE_ICMS_CST)
export type NfceIcmsCst = z.infer<typeof NfceIcmsCst>

export const FISCAL_ORIGINS = ['0', '1', '2', '3', '4', '5', '6', '7', '8'] as const

const Rate = z.number().min(0).max(100)

export const ProductFiscal = z.object({
  origin: z.enum(FISCAL_ORIGINS).optional(),
  cfop: z
    .string()
    .regex(/^\d{4}$/)
    .optional(),
  icms: z
    .object({
      code: z
        .string()
        .regex(/^\d{2,3}$/)
        .optional(),
      rate: Rate.optional(),
      baseReduction: Rate.optional(),
    })
    .optional(),
  pisCofins: z
    .object({
      cst: z
        .string()
        .regex(/^\d{2}$/)
        .optional(),
      pisRate: Rate.optional(),
      cofinsRate: Rate.optional(),
    })
    .optional(),
  ibsCbs: z
    .object({
      cst: z
        .string()
        .regex(/^\d{3}$/)
        .optional(),
      classification: z
        .string()
        .regex(/^\d{6}$/)
        .optional(),
    })
    .optional(),
})
export type ProductFiscal = z.infer<typeof ProductFiscal>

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
  defaultIcmsCst: NfceIcmsCst,
  defaultIcmsRate: Rate,
  defaultPisRate: Rate,
  defaultCofinsRate: Rate,
  defaultIbsCbsCst: z.string().regex(/^\d{3}$/),
  defaultIbsCbsClassification: z.string().regex(/^\d{6}$/),
  simplesIbsCbs: z.boolean(),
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

export function isValidStateRegistration(registration: string, cityIbgeCode: string): boolean {
  const state = stateOfIbgeCity(cityIbgeCode)
  if (!state) return false
  return isValidStateRegistrationFor(state, registration)
}

export function formatAccessKey(key: string): string {
  return key.replace(/(\d{4})(?=\d)/g, '$1 ')
}
