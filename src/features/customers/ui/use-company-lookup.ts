'use client'

import { Address } from '@/domain'
import { readJson } from '@/shared/http'
import { isValidCnpj } from '@cbrl/br/tax-id'
import { useEffect, useState } from 'react'
import { z } from 'zod'

const CompanyFound = z.object({
  legalName: z.string(),
  tradeName: z.string().nullable(),
  address: Address.nullable(),
})
export type CompanyFound = z.infer<typeof CompanyFound>

const LookupError = z.object({ error: z.string().optional() })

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
    fetch(`/api/tax-id/${digits}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await readJson(res, (v: unknown) => LookupError.parse(v)).catch(() => ({
            error: undefined,
          }))
          if (!cancelled) {
            setState({
              loading: false,
              data: null,
              error: body.error ?? 'Não foi possível consultar o CNPJ. Preencha à mão.',
            })
          }
          return
        }
        const data = await readJson(res, (v: unknown) => CompanyFound.parse(v))
        if (!cancelled) setState({ loading: false, data, error: null })
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            loading: false,
            data: null,
            error: 'Não foi possível consultar o CNPJ. Preencha à mão.',
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [active, digits])

  return active ? state : { loading: false, data: null, error: null }
}
