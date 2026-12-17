import { assertEquals } from '@std/assert'
import { deployedEnvironment, environmentAllowed } from './environment.ts'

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
