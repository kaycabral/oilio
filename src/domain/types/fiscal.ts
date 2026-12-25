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

export const ServiceCodes = z.object({
  nationalCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  nbs: z
    .string()
    .regex(/^\d{9}$/)
    .optional(),
  municipalCode: z
    .string()
    .regex(/^[0-9A-Za-z]{1,20}$/)
    .optional(),
})
export type ServiceCodes = z.infer<typeof ServiceCodes>

export const ProductFiscal = z.object({
  service: ServiceCodes.optional(),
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
  taxUnit: z
    .object({
      unit: z.string().regex(/^[A-Za-z0-9]{1,6}$/),
      factor: z.number().positive(),
    })
    .optional(),
  difal: z
    .object({
      internalRate: Rate.optional(),
      fcpRate: Rate.optional(),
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

export const SCALE_CODE_LENGTHS = [4, 5, 6] as const
export const ScaleCodeLength = z.union([z.literal(4), z.literal(5), z.literal(6)])
export const SCALE_VALUES = ['price', 'weight'] as const
export const ScaleValue = z.enum(SCALE_VALUES)

export const NfceRegistryCheck = z.union([
  z.object({
    status: z.literal('found'),
    checkedAt: z.string(),
    stateRegistration: z.string(),
    enabled: z.boolean(),
    taxRegime: z.string().nullable().catch(null),
    name: z.string().catch(''),
  }),
  z.object({
    status: z.enum(['not_found', 'unsupported', 'unavailable']),
    checkedAt: z.string(),
  }),
])
export type NfceRegistryCheck = z.infer<typeof NfceRegistryCheck>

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
  buyerIdThresholdCents: z.number().int().min(0),
  scaleCodeLength: ScaleCodeLength,
  scaleValue: ScaleValue,
  offlineContingency: z.boolean(),
  autoIssue: z.boolean(),
  registryCheck: NfceRegistryCheck.nullable(),
  derivedTaxation: z.boolean().optional(),
  normalRegime: z.enum(['presumido', 'real']).nullable().optional(),
})
export type NfceSettings = z.infer<typeof NfceSettings>

export const NFSE_SPECIAL_REGIMES = [0, 1, 2, 3, 4, 5, 6, 9] as const

export const NfseSettings = z.object({
  unitId: z.string(),
  enabled: z.boolean(),
  environment: NfceEnvironment,
  municipalRegistration: z.string().nullable(),
  cityIbgeCode: z.string().nullable(),
  series: z.number().int().min(1).max(99999),
  nextNumber: z.number().int().min(1),
  defaultNationalCode: z.string().nullable(),
  defaultNbs: z.string().nullable(),
  issRate: z.number().min(0).max(5),
  simplesTaxRate: z.number().min(0).max(100).nullable(),
  specialRegime: z.number().int(),
  ibsCbs: z.boolean(),
  operationCode: z.string().regex(/^\d{6}$/),
  defaultIbsCbsCst: z.string().regex(/^\d{3}$/),
  defaultIbsCbsClassification: z.string().regex(/^\d{6}$/),
})
export type NfseSettings = z.infer<typeof NfseSettings>

export const NFSE_DOCUMENT_STATUSES = [
  'pending',
  'issued',
  'rejected',
  'cancelled',
  'replaced',
] as const
export const NfseDocumentStatus = z.enum(NFSE_DOCUMENT_STATUSES)
export type NfseDocumentStatus = z.infer<typeof NfseDocumentStatus>

export const NfseDocument = z.object({
  id: z.string(),
  orderId: z.string(),
  environment: NfceEnvironment,
  series: z.number().int(),
  number: z.number().int(),
  status: NfseDocumentStatus,
  accessKey: z.string().nullable(),
  statusMessage: z.string().nullable(),
  issuedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  danfseUrl: z.string().nullable(),
  replacesId: z.string().nullable(),
  customerTaxId: z.string().nullable(),
  customerName: z.string().nullable(),
  amountCents: z.number().int().nullable(),
  createdAt: z.string(),
})
export type NfseDocument = z.infer<typeof NfseDocument>

export const FISCAL_DOCUMENT_STATUSES = [
  'pending',
  'contingency',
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
  cancelProtocol: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  totalCents: z.number().int().nullable(),
  contingencySince: z.string().nullable(),
  contingencyRejectedAt: z.string().nullable(),
  createdAt: z.string(),
})
export type FiscalDocument = z.infer<typeof FiscalDocument>

export const CERTIFICATE_RENEWAL_NOTICE_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

export function certificateDaysLeft(notAfter: string | null, now: Date): number | null {
  if (!notAfter) return null
  return Math.floor((new Date(notAfter).getTime() - now.getTime()) / DAY_MS)
}

export function isValidStateRegistration(registration: string, cityIbgeCode: string): boolean {
  const state = stateOfIbgeCity(cityIbgeCode)
  if (!state) return false
  return isValidStateRegistrationFor(state, registration)
}

export function formatAccessKey(key: string): string {
  return key.replace(/(\d{4})(?=\d)/g, '$1 ')
}
