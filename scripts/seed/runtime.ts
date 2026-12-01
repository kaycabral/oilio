// Seed runtime boot/teardown + the shared clock.
//
// The seed writes rows through the service-role Data API client (`db.ts`); the
// only direct Postgres connection is the `postgres` owner pool the reset uses to
// TRUNCATE the local stack (`pnpm db:start` first).

import { Pool } from 'pg'

import { readLocalSupabase } from '../local-supabase'

// One frozen ISO clock for the whole run, captured ONCE at module load, so every
// row shares one `createdAt` and the run is internally deterministic. Anchored
// to noon UTC of the REAL day (#B2): the demo agenda is alive around "today".
export const NOW = (() => {
  const d = new Date()
  d.setUTCHours(12, 0, 0, 0)
  return d
})()
export const now = NOW.toISOString()

// An ISO timestamp `days` away from the seed anchor (negative = past).
export function daysFromNow(days: number, hour = 12): string {
  const d = new Date(NOW)
  d.setUTCDate(d.getUTCDate() + days)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

let pool: Pool | undefined

export function bootSeed(): Pool {
  const ownerDbUrl = readLocalSupabase().ownerDbUrl
  process.env.OILIO_DATABASE_URL = ownerDbUrl
  pool ??= new Pool({ connectionString: ownerDbUrl })
  return pool
}

export async function shutdownSeed(): Promise<void> {
  await pool?.end()
  pool = undefined
}
