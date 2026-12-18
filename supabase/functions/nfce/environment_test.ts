import { CertificateError } from '@cbrl/dfe'
import { assertEquals, assertThrows } from '@std/assert'
import { databaseEnvironment, deployedEnvironment, environmentAllowed } from './environment.ts'

Deno.test('a project without the secret is homologation', () => {
  assertEquals(deployedEnvironment(undefined), 'homologation')
  assertEquals(deployedEnvironment(''), 'homologation')
  assertEquals(deployedEnvironment('Production'), 'homologation')
  assertEquals(deployedEnvironment('production'), 'production')
})

Deno.test('the database and the deploy must agree', () => {
  assertEquals(environmentAllowed('homologation', 'homologation'), true)
  assertEquals(environmentAllowed('production', 'production'), true)
  assertEquals(environmentAllowed('production', 'homologation'), false)
  assertEquals(environmentAllowed('homologation', 'production'), false)
})

Deno.test('the database environment is taken as it is', () => {
  assertEquals(databaseEnvironment('production'), 'production')
  assertEquals(databaseEnvironment('homologation'), 'homologation')
})

Deno.test('a missing or unknown database environment is refused, never defaulted', () => {
  for (const value of [null, undefined, '', 'Production', 1]) {
    assertThrows(() => databaseEnvironment(value), CertificateError, 'fiscal_environment_unknown')
  }
})
