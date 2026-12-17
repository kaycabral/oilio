import type { Lookup, PostalCodeLookup } from '@/shared/lookup/lookup'
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCepLookup } from './use-cep-lookup'

const lookupPostalCode = vi.fn<(cep: string) => Promise<Lookup<PostalCodeLookup>>>()
vi.mock('@/shared/lookup/lookup', () => ({
  lookupPostalCode: (cep: string) => lookupPostalCode(cep),
}))

const ADDRESS: PostalCodeLookup = {
  postalCode: '01001000',
  state: 'SP',
  city: 'São Paulo',
  neighborhood: 'Sé',
  street: 'Praça da Sé',
}

beforeEach(() => {
  lookupPostalCode.mockReset()
})

describe('useCepLookup', () => {
  it('returns the address of a complete CEP', async () => {
    lookupPostalCode.mockResolvedValue({ ok: true, data: ADDRESS })

    const { result } = renderHook(() => useCepLookup('01001-000'))

    await waitFor(() => expect(result.current.data).toEqual(ADDRESS))
    expect(lookupPostalCode).toHaveBeenCalledWith('01001000')
    expect(result.current.error).toBeNull()
  })

  it('surfaces a friendly fixed message when the lookup could not run', async () => {
    lookupPostalCode.mockResolvedValue({ ok: false, error: null })

    const { result } = renderHook(() => useCepLookup('01001000'))

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toBeNull()
    expect(result.current.error).toBe('Não foi possível consultar o CEP. Tente novamente.')
  })

  it('preserves the business message of a failed lookup (ADR 0015 origin boundary)', async () => {
    lookupPostalCode.mockResolvedValue({ ok: false, error: 'CEP não encontrado.' })

    const { result } = renderHook(() => useCepLookup('01001000'))

    await waitFor(() => expect(result.current.error).toBe('CEP não encontrado.'))
    expect(result.current.data).toBeNull()
  })

  it('does not query and clears error for an incomplete CEP', () => {
    const { result } = renderHook(() => useCepLookup('0100'))

    expect(lookupPostalCode).not.toHaveBeenCalled()
    expect(result.current.error).toBeNull()
  })
})
