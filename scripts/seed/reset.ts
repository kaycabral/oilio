// Idempotent reset of the local `oilio` database before seeding.
//
// The seed uses fixed ids, so re-running it without a reset would raise 23505 on
// the first insert. So the seed empties every public table first. This is a
// LOCAL DEV database — a disposable, re-seedable fixture, never production — and
// `seedDb()` refuses any Supabase API that is not on a loopback host, so this
// can never touch a remote/shared database. (oilio runs in production; only THIS
// local fixture is wipeable. Audit #1383.)

import type { Database } from '@/shared/db/database.types'

import { seedDb } from './db'

type Tables = Database['public']['Tables']
type TableName = keyof Tables

// One always-present column per table: PostgREST refuses a DELETE without a
// filter, so each table is emptied with `<column> IS NOT NULL`. Typed against
// the generated schema, so a new table fails typecheck until it is listed here.
// Configuration seeded by migrations (the Free limits) is never emptied.
type ConfigTable =
  | 'free_quotas'
  | 'difal_state_rates'
  | 'fiscal_difal_rates'
  | 'fiscal_st_rules'
  | 'ibge_cities'
  | 'fiscal_reference_datasets'
  | 'fiscal_reference_events'
  | 'fiscal_ncm_codes'
  | 'fiscal_ncm_changes'
type DataTable = Exclude<TableName, ConfigTable>
const FILTER_COLUMN: {
  [T in DataTable]: keyof Tables[T]['Row'] & string
} = {
  agenda_blocks: 'id',
  appointments: 'id',
  self_booking_blocked: 'id',
  import_links: 'external_id',
  data_imports: 'id',
  company_registry_cache: 'cnpj',
  nfse_iss_rate_cache: 'city_ibge_code',
  registry_lookup_requests: 'org_id',
  lead_qr_scans: 'id',
  inbound_fiscal_document_items: 'document_id',
  inbound_fiscal_documents: 'id',
  inbound_fiscal_events: 'access_key',
  inbound_dfe_state: 'unit_id',
  org_features: 'org_id',
  fiscal_documents: 'id',
  nfe_documents: 'id',
  org_difal_rates: 'org_id',
  nfe_events: 'id',
  unit_nfe_settings: 'unit_id',
  fiscal_number_voids: 'id',
  nfse_documents: 'id',
  unit_nfse_settings: 'unit_id',
  unit_nfce_settings: 'unit_id',
  unit_google_business: 'unit_id',
  cash_movements: 'id',
  catalog_items: 'id',
  categories: 'id',
  charges: 'id',
  client_funnel_events: 'id',
  commissions: 'id',
  customers: 'id',
  fixed_cost_overrides: 'id',
  fixed_costs: 'id',
  goals: 'id',
  invites: 'id',
  member_funnel_events: 'id',
  member_operation_services: 'member_operation_id',
  member_service_commissions: 'member_operation_id',
  member_operation_units: 'member_operation_id',
  member_operations: 'id',
  memberships: 'id',
  message_templates: 'org_id',
  notifications: 'id',
  orders: 'id',
  org_billing: 'id',
  org_links: 'org_id',
  org_roles: 'id',
  orgs: 'id',
  plan_included_categories: 'plan_id',
  plan_included_items: 'plan_id',
  products: 'gtin14',
  product_enrichment_queue: 'gtin14',
  product_observations: 'gtin14',
  stripe_webhook_events: 'event_id',
  subscription_plans: 'id',
  subscriptions: 'id',
  unit_billing: 'unit_id',
  unit_billing_holds: 'unit_id',
  units: 'id',
  users: 'uid',
}

const FOREIGN_KEY_VIOLATION = '23503'

// Deletes every row of every table. A table still referenced by another one
// fails with 23503 and is retried on the next pass, after its dependents are
// gone, so no hand-maintained FK order is needed.
export async function resetDatabase(): Promise<void> {
  const db = seedDb()
  let pending = Object.keys(FILTER_COLUMN).filter((t): t is DataTable => t in FILTER_COLUMN)
  while (pending.length > 0) {
    const blocked: DataTable[] = []
    for (const table of pending) {
      const { error } = await db.from(table).delete().not(FILTER_COLUMN[table], 'is', null)
      if (error?.code === FOREIGN_KEY_VIOLATION) blocked.push(table)
      else if (error) throw new Error(`reset ${table}: ${error.message}`)
    }
    if (blocked.length === pending.length) {
      throw new Error(`reset stuck on foreign keys: ${blocked.join(', ')}`)
    }
    pending = blocked
  }
}
