// Idempotent sync of the Stripe catalog (Products + per-unit Prices) for the
// Assinatura Oilio (SaaS billing, lojista → Oilio). ONE declarative source of
// truth → upsert into whatever account STRIPE_SECRET_KEY points at (test OR
// live — the script is environment-agnostic by design). This is how the test
// catalog gets replicated to live without hand-creating objects in the
// dashboard, so test and prod never drift.
//
// Canonical prices: docs/stripe-setup.md (derived from the Wiki PRD
// `Produto/PRD-Monetizacao-SaaS` §5). Full price per unit, no extra-unit
// discount; Stripe computes the total from the checkout `quantity`.
//
// Idempotency contract: every managed object carries `metadata.managed_by =
// 'oilio-sync'` plus `tier`/`cycle`. The sync matches on that metadata (NOT on
// name/id), so re-running never duplicates — it finds the existing object and
// reconciles it. Prices are immutable in Stripe (amount/interval can't be
// edited), so a changed amount means: create the new Price, and the old one is
// left active but unreferenced (report it — never auto-archive money objects).
//
// Usage:
//   STRIPE_SECRET_KEY=sk_test_... tsx scripts/sync-stripe-catalog.ts           # dry-run (default)
//   STRIPE_SECRET_KEY=sk_live_... tsx scripts/sync-stripe-catalog.ts --apply   # actually write
//
// Dry-run prints the plan (create/reuse per object) and writes nothing. --apply
// performs the creates and prints the resulting price ids ready for the env vars.

import { STRIPE_API_VERSION } from '@/shared/billing/stripe-api-version'
import { requireEnv } from '@cbrl/env'
import Stripe from 'stripe'

const MANAGED_BY = 'oilio-sync'

type Cycle = 'monthly' | 'annual'

type PriceSpec = {
  cycle: Cycle
  interval: Stripe.PriceCreateParams.Recurring.Interval
  // Per-unit amount in CENTS (BRL); Stripe multiplies by the checkout quantity.
  unitAmount: number
  // The env var this price id feeds, printed after --apply for convenience.
  envVar: string
}

type ProductSpec = {
  tier: 'pro'
  name: string
  description: string
  prices: PriceSpec[]
}

// Declarative catalog — the single source of truth. Annual = 2 months free
// (monthly × 10). Amounts in cents. Keep in lockstep with stripe-setup.md.
const CATALOG: ProductSpec[] = [
  {
    tier: 'pro',
    name: 'Oilio Pro',
    description:
      'Plano Pro do Oilio, cobrado por unidade (loja). Inclui equipe, clientes e catálogo ilimitados, planos de assinatura para seus clientes, comissões da equipe, relatórios de vendas, copiloto de meta de lucro e suporte prioritário.',
    prices: [
      {
        cycle: 'monthly',
        interval: 'month',
        // R$ 149 per unit, no extra-unit discount.
        unitAmount: 14900,
        envVar: 'STRIPE_PRICE_PRO_MONTHLY',
      },
      {
        cycle: 'annual',
        interval: 'year',
        // R$ 1.490/ano per unit (R$ 149 × 10 — 2 months free).
        unitAmount: 149000,
        envVar: 'STRIPE_PRICE_PRO_ANNUAL',
      },
    ],
  },
]

const apply = process.argv.includes('--apply')

function log(line: string): void {
  process.stdout.write(`${line}\n`)
}

// Find the Product this sync manages for a tier, or null. Matches on our
// metadata, not the name — a manually-renamed product is still "ours".
async function findManagedProduct(stripe: Stripe, tier: string): Promise<Stripe.Product | null> {
  // search is eventually-consistent but fine here (catalog changes are rare and
  // this runs deliberately, not in a hot path).
  const res = await stripe.products.search({
    query: `active:'true' AND metadata['managed_by']:'${MANAGED_BY}' AND metadata['tier']:'${tier}'`,
  })
  return res.data[0] ?? null
}

async function findManagedPrice(
  stripe: Stripe,
  productId: string,
  tier: string,
  cycle: Cycle,
): Promise<Stripe.Price | null> {
  const res = await stripe.prices.search({
    query: `active:'true' AND product:'${productId}' AND metadata['managed_by']:'${MANAGED_BY}' AND metadata['tier']:'${tier}' AND metadata['cycle']:'${cycle}'`,
  })
  const hit = res.data[0]
  if (!hit) return null
  return hit
}

// Does an existing Price already match the spec's amounts/interval? Prices are
// immutable, so a mismatch means we must create a NEW one (never edit).
function priceMatches(price: Stripe.Price, spec: PriceSpec): boolean {
  if (price.currency !== 'brl') return false
  if (price.recurring?.interval !== spec.interval) return false
  return price.billing_scheme === 'per_unit' && price.unit_amount === spec.unitAmount
}

async function ensureProduct(stripe: Stripe, spec: ProductSpec): Promise<string> {
  const existing = await findManagedProduct(stripe, spec.tier)
  if (existing) {
    log(`  product [${spec.tier}] reuse ${existing.id} ("${existing.name}")`)
    return existing.id
  }
  if (!apply) {
    log(`  product [${spec.tier}] WOULD CREATE "${spec.name}"`)
    return `(dry-run:${spec.tier})`
  }
  const created = await stripe.products.create({
    name: spec.name,
    description: spec.description,
    metadata: { managed_by: MANAGED_BY, tier: spec.tier },
  })
  log(`  product [${spec.tier}] CREATED ${created.id}`)
  return created.id
}

// Returns [envVar, priceId] for reporting; priceId is a placeholder in dry-run.
async function ensurePrice(
  stripe: Stripe,
  productId: string,
  tier: string,
  spec: PriceSpec,
): Promise<[string, string]> {
  // In dry-run with a placeholder product id we can't query prices; report intent.
  const existing = productId.startsWith('(dry-run')
    ? null
    : await findManagedPrice(stripe, productId, tier, spec.cycle)

  if (existing && priceMatches(existing, spec)) {
    log(`  price [${tier}/${spec.cycle}] reuse ${existing.id}`)
    return [spec.envVar, existing.id]
  }
  if (existing && !priceMatches(existing, spec)) {
    log(
      `  price [${tier}/${spec.cycle}] MISMATCH on ${existing.id} (amount/interval changed) → will create a new Price; archive the old one manually after repointing env`,
    )
  }
  if (!apply) {
    log(
      `  price [${tier}/${spec.cycle}] WOULD CREATE per-unit ${spec.unitAmount} BRL ${spec.interval}`,
    )
    return [spec.envVar, `(dry-run:${tier}/${spec.cycle})`]
  }
  const created = await stripe.prices.create({
    product: productId,
    currency: 'brl',
    nickname: `${tier} ${spec.cycle} (por unidade, sem desconto por unidade)`,
    recurring: { interval: spec.interval },
    unit_amount: spec.unitAmount,
    metadata: { managed_by: MANAGED_BY, tier, cycle: spec.cycle },
  })
  log(`  price [${tier}/${spec.cycle}] CREATED ${created.id}`)
  return [spec.envVar, created.id]
}

async function main(): Promise<void> {
  const secret = requireEnv('STRIPE_SECRET_KEY')
  const stripe = new Stripe(secret, { apiVersion: STRIPE_API_VERSION })
  const mode = apply ? 'APPLY' : 'DRY-RUN'
  // Surface which environment we're pointed at (test vs live) from the key
  // prefix — a guard against accidentally applying to the wrong account.
  const live = secret.includes('_live_')
  log(`Stripe catalog sync — ${mode} — ${live ? 'LIVE' : 'TEST'} mode`)
  log('')

  const envLines: [string, string][] = []
  for (const product of CATALOG) {
    log(`${product.name}:`)
    const productId = await ensureProduct(stripe, product)
    for (const price of product.prices) {
      envLines.push(await ensurePrice(stripe, productId, product.tier, price))
    }
    log('')
  }

  log('Price ids for the env (test → .env.local, live → Secret Manager / --set-env-vars):')
  for (const [envVar, id] of envLines) log(`  ${envVar}=${id}`)
  if (!apply) {
    log('')
    log('DRY-RUN — nothing was written. Re-run with --apply to create missing objects.')
  }
}

main().catch((err: unknown) => {
  process.stderr.write(
    `sync-stripe-catalog failed: ${err instanceof Error ? err.message : String(err)}\n`,
  )
  process.exit(1)
})
