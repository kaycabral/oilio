import type {
  CustomerSkipReason,
  ImportedCustomer,
  NormalizedCustomer,
} from './cashbarber-customer'

export type ExistingCustomer = {
  customerId: string
  claimed: boolean
  name: string | null
  mobile: string | null
  email: string | null
  birthDate: string | null
  taxId: string | null
  hasAddress: boolean
  externalId: string | null
}

export type CustomerImportOp =
  | ({ op: 'create' } & ImportedCustomer)
  | ({ op: 'fill'; customerId: string } & ImportedCustomer)
  | ({ op: 'link'; customerId: string } & ImportedCustomer)

export type CustomerImportSummary = {
  total: number
  create: number
  fill: number
  link: number
  unchanged: number
  skipped: Record<CustomerSkipReason | 'duplicate', number>
}

export type CustomerImportPlan = {
  ops: CustomerImportOp[]
  summary: CustomerImportSummary
}

function addsSomething(existing: ExistingCustomer, incoming: ImportedCustomer): boolean {
  return (
    (!existing.name && incoming.name.length > 0) ||
    (!existing.mobile && incoming.mobile !== null) ||
    (!existing.email && incoming.email !== null) ||
    (!existing.birthDate && incoming.birthDate !== null) ||
    (!existing.taxId && incoming.taxId !== null) ||
    (!existing.hasAddress && incoming.address !== null)
  )
}

function absorb(existing: ExistingCustomer, incoming: ImportedCustomer): ExistingCustomer {
  if (existing.claimed) return existing
  return {
    ...existing,
    name: existing.name ?? incoming.name,
    mobile: existing.mobile ?? incoming.mobile,
    email: existing.email ?? incoming.email,
    birthDate: existing.birthDate ?? incoming.birthDate,
    taxId: existing.taxId ?? incoming.taxId,
    hasAddress: existing.hasAddress || incoming.address !== null,
  }
}

class CustomerIndex {
  private readonly byExternal = new Map<string, ExistingCustomer>()
  private readonly byTaxId = new Map<string, ExistingCustomer>()
  private readonly byMobile = new Map<string, ExistingCustomer>()
  private readonly byEmail = new Map<string, ExistingCustomer>()

  constructor(customers: readonly ExistingCustomer[]) {
    for (const customer of customers) this.put(customer)
  }

  put(customer: ExistingCustomer, externalId?: string): void {
    if (customer.externalId) this.byExternal.set(customer.externalId, customer)
    if (externalId) this.byExternal.set(externalId, customer)
    if (customer.taxId && !this.byTaxId.has(customer.taxId))
      this.byTaxId.set(customer.taxId, customer)
    if (customer.mobile && !this.byMobile.has(customer.mobile))
      this.byMobile.set(customer.mobile, customer)
    if (customer.email && !this.byEmail.has(customer.email))
      this.byEmail.set(customer.email, customer)
  }

  match(incoming: ImportedCustomer): ExistingCustomer | undefined {
    return (
      this.byExternal.get(incoming.externalId) ??
      (incoming.taxId ? this.byTaxId.get(incoming.taxId) : undefined) ??
      (incoming.mobile ? this.byMobile.get(incoming.mobile) : undefined) ??
      (incoming.email ? this.byEmail.get(incoming.email) : undefined)
    )
  }
}

export function planCustomerImport(
  normalized: readonly NormalizedCustomer[],
  existing: readonly ExistingCustomer[],
): CustomerImportPlan {
  const index = new CustomerIndex(existing)
  const createdInBatch = new Set<ExistingCustomer>()
  const ops: CustomerImportOp[] = []
  const summary: CustomerImportSummary = {
    total: normalized.length,
    create: 0,
    fill: 0,
    link: 0,
    unchanged: 0,
    skipped: { no_name: 0, placeholder: 0, duplicate: 0 },
  }

  for (const entry of normalized) {
    if (!entry.ok) {
      summary.skipped[entry.reason] += 1
      continue
    }
    const incoming = entry.customer
    const match = index.match(incoming)

    if (!match) {
      const created: ExistingCustomer = {
        customerId: `new:${incoming.externalId}`,
        claimed: false,
        name: incoming.name,
        mobile: incoming.mobile,
        email: incoming.email,
        birthDate: incoming.birthDate,
        taxId: incoming.taxId,
        hasAddress: incoming.address !== null,
        externalId: incoming.externalId,
      }
      createdInBatch.add(created)
      index.put(created)
      ops.push({ op: 'create', ...incoming })
      summary.create += 1
      continue
    }

    if (createdInBatch.has(match)) {
      summary.skipped.duplicate += 1
      continue
    }

    if (match.claimed) {
      if (match.externalId === incoming.externalId) {
        summary.unchanged += 1
        continue
      }
      ops.push({ op: 'link', customerId: match.customerId, ...incoming })
      index.put(match, incoming.externalId)
      summary.link += 1
      continue
    }

    if (!addsSomething(match, incoming) && match.externalId === incoming.externalId) {
      summary.unchanged += 1
      continue
    }
    ops.push({ op: 'fill', customerId: match.customerId, ...incoming })
    const absorbed = absorb(match, incoming)
    Object.assign(match, absorbed)
    index.put(match, incoming.externalId)
    summary.fill += 1
  }

  return { ops, summary }
}
