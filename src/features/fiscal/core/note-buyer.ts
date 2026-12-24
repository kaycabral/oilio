import { formatCnpj, formatCpf, parseTaxId } from '@cbrl/br/tax-id'

export type SaleCustomer = {
  readonly id: string
  readonly name: string
  readonly mobile: string
  readonly taxId: string | null
}

/** @remarks Digits of a valid CPF or CNPJ typed for the note, or null while it is incomplete or invalid. */
export function noteBuyerTaxId(raw: string): string | null {
  return parseTaxId(raw)?.value ?? null
}

export function formatNoteTaxId(taxId: string | null): string {
  if (!taxId) return ''
  return taxId.length === 14 ? formatCnpj(taxId) : formatCpf(taxId)
}

export function maskNoteTaxId(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14)
  if (digits.length === 11 || digits.length === 14) return formatNoteTaxId(digits)
  return digits
}

export type NoteBuyerPlan =
  | { readonly kind: 'none' }
  | { readonly kind: 'lookup'; readonly taxId: string }
  | { readonly kind: 'offer_save'; readonly taxId: string }

/**
 * @remarks What the "CPF na nota" field does with what was typed. A sale
 * without customer looks the CPF/CNPJ up among the customers (a match links
 * the sale). A sale whose customer has no CPF on file offers to save the CPF
 * typed. A CPF different from the customer's own goes on the note only: the
 * sale stays with the customer. Nothing here creates a customer.
 */
export function noteBuyerPlan(customer: SaleCustomer | null, raw: string): NoteBuyerPlan {
  const taxId = noteBuyerTaxId(raw)
  if (taxId === null) return { kind: 'none' }
  if (customer === null) return { kind: 'lookup', taxId }
  if (customer.taxId === null && taxId.length === 11) return { kind: 'offer_save', taxId }
  return { kind: 'none' }
}

/** @remarks Saving the CPF typed is offered named after the sale's customer, so the operator sees on whom it lands. */
export function saveOffer(
  plan: NoteBuyerPlan,
  customer: SaleCustomer | null,
): { readonly taxId: string; readonly label: string } | null {
  if (plan.kind !== 'offer_save' || customer === null) return null
  return { taxId: plan.taxId, label: `Salvar CPF no cadastro de ${customer.name}` }
}
