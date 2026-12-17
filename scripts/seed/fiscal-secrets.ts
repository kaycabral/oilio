// Loads a pilot's real fiscal secrets (A1 certificate + homologation CSC) into
// the local stack from `.env.local`, which is gitignored: the repo is public,
// so the seed only knows the variable names. Each secret goes through the same
// path as the unit screen — the `nfce` Edge Function stores the certificate,
// `save_unit_nfce_settings` stores the CSC — signed in as the unit's owner.
// Missing variables (or the functions not being served) skip with a note.

import { DEV_USER } from '@/shared/auth/dev-user'
import type { Database } from '@/shared/db/database.types'
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { readLocalSupabase } from '../local-supabase'

export interface FiscalSecretsInput {
  label: string
  orgId: string
  unitId: string
  envPrefix: string
  ownerEmail?: string
  settings?: {
    stateRegistration: string
    cityIbgeCode: string
    series: number
    nextNumber: number
    cscId: string
    simplesIbsCbs: boolean
  }
}

export async function seedFiscalSecrets(input: FiscalSecretsInput): Promise<void> {
  const pfxPath = process.env[`${input.envPrefix}_PFX_PATH`]
  const pfxPassword = process.env[`${input.envPrefix}_PFX_PASSWORD`]
  const csc = process.env[`${input.envPrefix}_NFCE_CSC`]
  if (!pfxPath && !csc) {
    console.log(
      `  · ${input.label}: no ${input.envPrefix}_* in .env.local — certificate/CSC via the screen`,
    )
    return
  }

  const local = readLocalSupabase()
  const db = createClient<Database>(local.apiUrl, local.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const signIn = await db.auth.signInWithPassword({
    email: input.ownerEmail ?? DEV_USER.email,
    password: DEV_USER.password,
  })
  if (signIn.error) throw signIn.error

  if (pfxPath && pfxPassword) {
    const result = await db.functions.invoke('nfce', {
      body: {
        action: 'certificate',
        orgId: input.orgId,
        unitId: input.unitId,
        pfxBase64: readFileSync(pfxPath).toString('base64'),
        password: pfxPassword,
      },
    })
    console.log(
      result.error
        ? `  · ${input.label}: certificate skipped (${String(result.error)}) — is \`pnpm functions:serve\` running?`
        : `  · ${input.label}: certificate loaded`,
    )
  }

  if (csc && input.settings) {
    const { error } = await db.rpc('save_unit_nfce_settings', {
      p_org_id: input.orgId,
      p_unit_id: input.unitId,
      p_enabled: true,
      p_state_registration: input.settings.stateRegistration,
      p_city_ibge_code: input.settings.cityIbgeCode,
      p_series: input.settings.series,
      p_next_number: input.settings.nextNumber,
      p_csc_id: input.settings.cscId,
      p_csc_secret: csc,
      p_default_cfop: '5102',
      p_default_csosn: '102',
      p_default_pis_cofins_cst: '49',
      p_default_icms_cst: '00',
      p_default_icms_rate: 0,
      p_default_pis_rate: 0,
      p_default_cofins_rate: 0,
      p_default_ibs_cbs_cst: '000',
      p_default_ibs_cbs_classification: '000001',
      p_simples_ibs_cbs: input.settings.simplesIbsCbs,
    })
    if (error) throw error
    console.log(`  · ${input.label}: homologation CSC loaded`)
  }
  await db.auth.signOut()
}
