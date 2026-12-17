'use client'

import { lookupPostalCode, type PostalCodeLookup } from '@/shared/lookup/lookup'
import { useEffect, useState } from 'react'

export type CepLookupResult = {
  loading: boolean
  data: PostalCodeLookup | null
  error: string | null
}

export function useCepLookup(cep: string): CepLookupResult {
  const digits = cep.replace(/\D/g, '')
  const [data, setData] = useState<PostalCodeLookup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (digits.length !== 8) {
      setData(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void lookupPostalCode(digits)
      .then((result) => {
        if (cancelled) return
        setData(result.ok ? result.data : null)
        setError(
          result.ok ? null : (result.error ?? 'Não foi possível consultar o CEP. Tente novamente.'),
        )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [digits])

  return { loading, data, error }
}
