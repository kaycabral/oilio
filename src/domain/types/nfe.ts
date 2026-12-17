import { z } from 'zod'
import { NfceEnvironment } from './fiscal'

export const NFE_CONTINGENCIES = ['svc-an', 'svc-rs'] as const
export const NfeContingency = z.enum(NFE_CONTINGENCIES)
export type NfeContingency = z.infer<typeof NfeContingency>

export const NfeSettings = z.object({
  unitId: z.string(),
  enabled: z.boolean(),
  environment: NfceEnvironment,
  series: z.number().int().min(0).max(889),
  nextNumber: z.number().int().min(1),
  contingency: NfeContingency.nullable(),
  contingencyReason: z.string().nullable(),
  contingencySince: z.string().nullable(),
})
export type NfeSettings = z.infer<typeof NfeSettings>

export const IE_INDICATORS = [1, 2, 9] as const
export const IeIndicator = z.union([z.literal(1), z.literal(2), z.literal(9)])
export type IeIndicator = z.infer<typeof IeIndicator>

export const FiscalRecipient = z.object({
  id: z.string(),
  taxId: z.string(),
  name: z.string(),
  stateRegistration: z.string().nullable(),
  ieIndicator: IeIndicator,
  email: z.string().nullable(),
  street: z.string(),
  number: z.string(),
  complement: z.string().nullable(),
  district: z.string(),
  cityIbgeCode: z.string(),
  cityName: z.string(),
  state: z.string(),
  postalCode: z.string(),
})
export type FiscalRecipient = z.infer<typeof FiscalRecipient>

export const NFE_DOCUMENT_STATUSES = [
  'pending',
  'authorized',
  'rejected',
  'denied',
  'cancelled',
] as const
export const NfeDocumentStatus = z.enum(NFE_DOCUMENT_STATUSES)
export type NfeDocumentStatus = z.infer<typeof NfeDocumentStatus>

export const NFE_PURPOSES = ['sale', 'return'] as const
export const NfePurpose = z.enum(NFE_PURPOSES)
export type NfePurpose = z.infer<typeof NfePurpose>

export const NfeCorrection = z.object({
  sequence: z.number().int(),
  correction: z.string(),
  protocol: z.string(),
  createdAt: z.string(),
})
export type NfeCorrection = z.infer<typeof NfeCorrection>

export const ReturnedLine = z.object({
  index: z.number().int().min(0),
  quantity: z.number().positive(),
})
export type ReturnedLine = z.infer<typeof ReturnedLine>

export const DifalRate = z.object({
  state: z.string().regex(/^[A-Z]{2}$/),
  internalRate: z.number().min(0).max(100),
  fcpRate: z.number().min(0).max(100),
  custom: z.boolean(),
})
export type DifalRate = z.infer<typeof DifalRate>

export const NfeDocument = z.object({
  id: z.string(),
  orderId: z.string(),
  purpose: NfePurpose,
  returnsId: z.string().nullable(),
  recipientName: z.string(),
  environment: NfceEnvironment,
  series: z.number().int(),
  number: z.number().int(),
  status: NfeDocumentStatus,
  contingency: z.boolean(),
  accessKey: z.string().nullable(),
  statusMessage: z.string().nullable(),
  protocol: z.string().nullable(),
  authorizedAt: z.string().nullable(),
  cancelProtocol: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  totalCents: z.number().int().nullable(),
  hasDanfe: z.boolean(),
  corrections: z.array(NfeCorrection),
  returnedItems: z.array(ReturnedLine),
  createdAt: z.string(),
})
export type NfeDocument = z.infer<typeof NfeDocument>
