import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadUnitAvailability } from './availability.actions'

const getPublicAvailability = vi.fn<(...args: unknown[]) => Promise<null>>()
const resolveScope = vi.fn<(...args: unknown[]) => Promise<null>>()

vi.mock('./availability', () => ({
  getPublicAvailability: (...args: unknown[]) => getPublicAvailability(...args),
}))
vi.mock('@/features/booking/adapters/subscription-scope.repo', () => ({
  resolveScopeForSessionBySlug: (...args: unknown[]) => resolveScope(...args),
}))

afterEach(() => vi.resetAllMocks())

const valid = {
  slug: 'barbearia',
  unitSlug: 'centro',
  serviceId: '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b',
  date: '2026-11-28',
}
const invalid = { ok: false, error: 'Disponibilidade indisponível' }

describe('loadUnitAvailability input validation', () => {
  it.each([
    ['slug longo', { ...valid, slug: 'a'.repeat(101) }],
    ['slug vazio', { ...valid, unitSlug: '' }],
    ['serviceId não-uuid', { ...valid, serviceId: 'x; drop' }],
    ['data fora do ISO', { ...valid, date: '28/11/2026' }],
    ['memberOperationId não-uuid', { ...valid, memberOperationId: 'abc' }],
    ['payload não-objeto', null],
  ])('rejeita %s sem consultar o banco', async (_, input) => {
    const res = await loadUnitAvailability(input)
    expect(res).toEqual(invalid)
    expect(resolveScope).not.toHaveBeenCalled()
    expect(getPublicAvailability).not.toHaveBeenCalled()
  })

  it('aceita input válido e repassa ao adapter', async () => {
    resolveScope.mockResolvedValue(null)
    getPublicAvailability.mockResolvedValue(null)
    const res = await loadUnitAvailability({ ...valid, memberOperationId: null })
    expect(res).toEqual(invalid)
    expect(getPublicAvailability).toHaveBeenCalledWith('barbearia', 'centro', {
      serviceId: valid.serviceId,
      date: valid.date,
      memberOperationId: null,
      timeScope: null,
    })
  })
})
