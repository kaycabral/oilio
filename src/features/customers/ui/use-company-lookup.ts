'use client'

import type { CompanyLookup } from '@/shared/company/company-lookup'
import { lookupCompany } from '@/shared/lookup/lookup'
import { isValidCnpj } from '@cbrl/br/tax-id'
import { useEffect, useState } from 'react'

export type CompanyFound = Pick<CompanyLookup, 'legalName' | 'tradeName' | 'address'>

export type CompanyLookupState = {
  loading: boolean
  data: CompanyFound | null
  error: string | null
}

export function useCompanyLookup(taxId: string, skip: string | null): CompanyLookupState {
  const digits = taxId.replace(/\D/g, '')
  const active = digits.length === 14 && isValidCnpj(digits) && digits !== skip
  const [state, setState] = useState<CompanyLookupState>({
    loading: false,
    data: null,
    error: null,
  })

  useEffect(() => {
    if (!active) return
    let cancelled = false
    setState({ loading: true, data: null, error: null })
    void lookupCompany(digits).then((result) => {
      if (cancelled) return
      setState(
        result.ok
          ? { loading: false, data: result.data, error: null }
          : {
              loading: false,
              data: null,
              error: result.error ?? 'Não foi possível consultar o CNPJ. Preencha à mão.',
            },
      )
    })
    return () => {
      cancelled = true
    }
  }, [active, digits])

  return active ? state : { loading: false, data: null, error: null }
}
