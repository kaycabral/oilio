import { z } from 'zod'

import { MoneySchema } from '@/domain/value-objects'

export const LEDGER_NATURES = [
  'revenue',
  'cmv',
  'csp',
  'expense_commercial',
  'expense_admin',
  'expense_financial',
  'tax_on_sale',
  'tax_on_profit',
] as const
export const LedgerNature = z.literal(LEDGER_NATURES)
export type LedgerNature = z.infer<typeof LedgerNature>

export const LEDGER_BEHAVIORS = ['variable', 'fixed'] as const
export const LedgerBehavior = z.literal(LEDGER_BEHAVIORS)
export type LedgerBehavior = z.infer<typeof LedgerBehavior>

export const LEDGER_LINKS = ['item', 'sale', 'unit'] as const
export const LedgerLink = z.literal(LEDGER_LINKS)
export type LedgerLink = z.infer<typeof LedgerLink>

export const LEDGER_SOURCES = ['order', 'commission', 'charge', 'cash_movement', 'manual'] as const
export const LedgerSource = z.literal(LEDGER_SOURCES)
export type LedgerSource = z.infer<typeof LedgerSource>

export const LedgerEntry = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  nature: LedgerNature,
  behavior: LedgerBehavior,
  link: LedgerLink,
  amountCents: MoneySchema,
  direction: z.literal(['in', 'out']),
  source: LedgerSource,
  sourceId: z.string(),
  itemId: z.string().nullable(),
  occurredAt: z.string(),
})
export type LedgerEntry = z.infer<typeof LedgerEntry>
