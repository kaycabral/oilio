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
  overQuota: number
  createLimit: number | null
  skipped: Record<CustomerSkipReason | 'shared_whatsapp' | 'duplicate', number>
}

export type CustomerImportPlan = {
  ops: CustomerImportOp[]
  summary: CustomerImportSummary
}

function addsSomething(existing: ExistingCustomer, incoming: ImportedCustomer): boolean {
  return (
    (!existing.name && incoming.name.length > 0) ||
    !existing.mobile ||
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
      this.byMobile.get(incoming.mobile) ??
      (incoming.email ? this.byEmail.get(incoming.email) : undefined)
    )
  }
}

function findSharedMobiles(normalized: readonly NormalizedCustomer[]): Set<string> {
  const seen = new Set<string>()
  const shared = new Set<string>()
  for (const entry of normalized) {
    if (!entry.ok) continue
    if (seen.has(entry.customer.mobile)) shared.add(entry.customer.mobile)
    seen.add(entry.customer.mobile)
  }
  return shared
}

function existingOp(match: ExistingCustomer, incoming: ImportedCustomer): 'fill' | 'link' | null {
  const alreadyLinked = match.externalId === incoming.externalId
  if (match.claimed) return alreadyLinked ? null : 'link'
  if (alreadyLinked && !addsSomething(match, incoming)) return null
  return 'fill'
}

export function planCustomerImport(
  normalized: readonly NormalizedCustomer[],
  existing: readonly ExistingCustomer[],
  createLimit: number | null = null,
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
    overQuota: 0,
    createLimit,
    skipped: { no_name: 0, no_whatsapp: 0, shared_whatsapp: 0, duplicate: 0 },
  }

  const sharedMobiles = findSharedMobiles(normalized)

  for (const entry of normalized) {
    if (!entry.ok) {
      summary.skipped[entry.reason] += 1
      continue
    }
    const incoming = entry.customer
    if (sharedMobiles.has(incoming.mobile)) {
      summary.skipped.shared_whatsapp += 1
      continue
    }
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
      if (createLimit !== null && summary.create >= createLimit) {
        summary.overQuota += 1
        continue
      }
      ops.push({ op: 'create', ...incoming })
      summary.create += 1
      continue
    }

    if (createdInBatch.has(match)) {
      summary.skipped.duplicate += 1
      continue
    }

    const op = existingOp(match, incoming)
    if (!op) {
      summary.unchanged += 1
      continue
    }
    ops.push({ op, customerId: match.customerId, ...incoming })
    Object.assign(match, absorb(match, incoming))
    index.put(match, incoming.externalId)
    summary[op] += 1
  }

  return { ops, summary }
}

export function attachAddresses(
  plan: CustomerImportPlan,
  detailed: readonly NormalizedCustomer[],
): CustomerImportPlan {
  const addresses = new Map<string, ImportedCustomer['address']>()
  for (const entry of detailed) {
    if (entry.ok) addresses.set(entry.customer.externalId, entry.customer.address)
  }
  return {
    ...plan,
    ops: plan.ops.map((op) => ({ ...op, address: addresses.get(op.externalId) ?? op.address })),
  }
}
