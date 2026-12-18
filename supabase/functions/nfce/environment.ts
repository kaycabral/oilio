import { CertificateError } from '@cbrl/dfe'

export type FiscalEnvironment = 'homologation' | 'production'

/**
 * The environment this Supabase project was deployed for (secret `FISCAL_ENVIRONMENT`).
 * Missing means homologation, so a project never reaches production by accident.
 */
export function deployedEnvironment(value: string | undefined): FiscalEnvironment {
  return value === 'production' ? 'production' : 'homologation'
}

/**
 * Two independent controls must agree before talking to SEFAZ/Sefin: the database
 * (`private.fiscal_config`, which pins every settings row) and the deploy secret.
 */
export function environmentAllowed(
  requested: FiscalEnvironment,
  deployed: FiscalEnvironment,
): boolean {
  return requested === deployed
}

/**
 * The environment the database pins every settings row to (`private.fiscal_config`,
 * read through the service-only RPC `fiscal_environment`). Anything else is refused:
 * guessing here would either talk to the wrong SEFAZ or hide why it was refused.
 */
export function databaseEnvironment(value: unknown): FiscalEnvironment {
  if (value === 'production' || value === 'homologation') return value
  throw new CertificateError('fiscal_environment_unknown')
}
