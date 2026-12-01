import { adminDb } from './admin-db'
import { e2eSupabase } from './app-env'
import { STRIPE_SECRET_KEY } from './secrets'
import { stripeApiBase } from './stripe-mock'

const TIMEOUT_MS = 30_000
const INTERVAL_MS = 200

async function tryDataApi(): Promise<boolean> {
  try {
    const { error } = await adminDb().from('orgs').select('org_id').limit(1)
    return error === null
  } catch {
    return false
  }
}

async function tryAuthHealth(): Promise<boolean> {
  const { apiUrl, secretKey } = e2eSupabase()
  try {
    const res = await fetch(`${apiUrl}/auth/v1/health`, { headers: { apikey: secretKey } })
    return res.ok
  } catch {
    return false
  }
}

async function tryStripeMock(): Promise<boolean> {
  try {
    const res = await fetch(`${stripeApiBase()}/v1/balance`, {
      headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` },
    })
    return res.ok
  } catch {
    return false
  }
}

async function waitFor(label: string, probe: () => Promise<boolean>): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < TIMEOUT_MS) {
    if (await probe()) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS))
  }
  throw new Error(
    `[e2e] ${label} warmup failed after ${TIMEOUT_MS}ms — local Supabase or stripe-mock may be down`,
  )
}

export default async function globalSetup(): Promise<void> {
  stripeApiBase()
  await Promise.all([
    waitFor('Auth', tryAuthHealth),
    waitFor('DataApi', tryDataApi),
    waitFor('StripeMock', tryStripeMock),
  ])
}
