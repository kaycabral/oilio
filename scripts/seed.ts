// Dev seed for local manual testing — the rich demo, written straight into the
// state tables (ADR 0022) through the service-role Data API client and the
// app's row mappers, plus Supabase Auth identities (local stack) for the
// personas a tester logs in as.
//
// It seeds the isolated orgs (paridade with the old seed) plus a second one for
// the default dev login:
//   • Barbearia do Zé   — the rich org (units across all agenda modes, catalog,
//                          member operations via the invite cascade, customers,
//                          subscription, appointments, agenda blocks, cash).
//   • Pizzaria do Tonho  — retail isolation org with closed sales.
//   • Comércio Esquina   — retail isolation org with closed sales.
//   • Studio Ana Informal + Ana Fiscal ME — the informal vs formalized fiscal pair.
//   • Depósito São José — Zé Owner's building-materials store: measure units
//                          and open sales in every quote state (#226).
//   • Rede Corte Fino   — Zé Owner's chain with eight units (switcher search)
//                          and one unit past due (red dot).
//   • Zé Tattoo Studio  — Zé Owner's second business (two units), so the
//                          account menu's org and unit switcher has both levels.
//
// The whole run is idempotent: it TRUNCATEs the local DB first (guarded to
// localhost) and uses fixed ids + a frozen clock, so re-running reproduces the
// exact same state. Prerequisite: a migrated local `oilio` Postgres
// (`pnpm db:start`).

import { seedBarbearia } from './seed/barbearia'
import { seedCbrl } from './seed/cbrl'
import { seedDeposito } from './seed/deposito'
import { rememberFiscalNumbering } from './seed/fiscal-numbering'
import { seedFormalizacao } from './seed/formalizacao'
import { mercadinhoSampleCodes, seedMercadinho } from './seed/mercadinho'
import { seedComercio, seedPizzaria } from './seed/pizzaria-comercio'
import { seedRedeVariasUnidades } from './seed/rede-varias-unidades'
import { resetDatabase } from './seed/reset'
import { seedTjFerragens } from './seed/tj-ferragens'
import { seedZeSegundoNegocio } from './seed/ze-segundo-negocio'

async function main(): Promise<void> {
  console.log('▸ resetting local oilio database…')
  await rememberFiscalNumbering(['seed-unit-tj', 'seed-cbrl-unit-matriz'])
  await resetDatabase()

  console.log('▸ seeding Barbearia do Zé (rich org)…')
  await seedBarbearia()

  console.log("▸ seeding Zé Tattoo Studio (Zé Owner's second business)…")
  await seedZeSegundoNegocio()

  console.log("▸ seeding Rede Corte Fino (Zé Owner's 8-unit chain, one unit past due)…")
  await seedRedeVariasUnidades()

  console.log("▸ seeding Depósito São José (Zé Owner's building-materials store, quotes)…")
  await seedDeposito()

  console.log("▸ seeding TJ Ferragens (Zé Owner's real-CNPJ store for SEFAZ homologation)…")
  await seedTjFerragens()

  console.log("▸ seeding Mercadinho Bom Preço (Zé Owner's mini market, checkout mode)…")
  await seedMercadinho()

  console.log('▸ seeding Pizzaria do Tonho (isolation)…')
  await seedPizzaria()

  console.log('▸ seeding Comércio Esquina (isolation)…')
  await seedComercio()

  console.log('▸ seeding formalization orgs (Ana Fiscal)…')
  await seedFormalizacao()

  console.log('▸ seeding cbrl (maker of Oilio — SaaS revenue + fixed costs)…')
  await seedCbrl()

  console.log(
    [
      '',
      '✓ seed complete — 11 orgs.',
      `  Caixa (Mercadinho Bom Preço): ${mercadinhoSampleCodes().join(' · ')}`,
      '  Login (local stack only, ENABLE_TEST_AUTH=true): POST /api/e2e-signin with one',
      '  of the emails below and password "oilio-local-dev" (see README § Scripts).',
      '  Each maps to a fixed seeded uid:',
      '    • dev@cbrl.local        — Zé Owner (Barbearia + Tattoo + Depósito + TJ + Rede, owner)',
      '    • ze.pro@cbrl.local     — Zé Barbeiro (member operator)',
      '    • recep@cbrl.local      — Paula (receptionist)',
      '    • cliente@cbrl.local    — Cliente Demo (customer)',
      '    • ana.fiscal@cbrl.local — Ana Fiscal (informal + formalized orgs)',
      '    • kayron@cbrl.local     — Kayron (cbrl, maker of Oilio)',
    ].join('\n'),
  )
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error('✕ seed failed:', err)
    process.exit(1)
  })
