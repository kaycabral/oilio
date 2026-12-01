import { z } from 'zod'

export const NonNegativeInt = z.number().int().min(0)

export const NonEmptyString = z.string().min(1)

export const MoneySchema = NonNegativeInt.brand<'Money'>()

export type Money = z.infer<typeof MoneySchema>

/** @remarks Brands a non-negative integer amount of cents; throws on anything else. */
export function Money(cents: number): Money {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new Error(`Money must be a non-negative integer, got ${cents}`)
  }
  return MoneySchema.parse(cents)
}

export const OrgIdSchema = NonEmptyString.brand<'OrgId'>()

export type OrgId = z.infer<typeof OrgIdSchema>

/** @remarks Brands a non-empty organization id; throws on anything else. */
export function OrgId(id: string): OrgId {
  if (id.length === 0) throw new Error(`OrgId must be a non-empty string, got '${id}'`)
  return OrgIdSchema.parse(id)
}
