import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupCompany, lookupPostalCode } from './lookup'

type Invoke = (
  name: string,
  options: { body: Record<string, string> },
) => Promise<{ data: unknown; error: Error | null }>

const invoke = vi.fn<Invoke>()
const browser = vi.hoisted(() => ({ configured: true }))

vi.mock('@cbrl/supabase/client', () => ({
  getSupabaseBrowserClient: () => (browser.configured ? { functions: { invoke } } : null),
}))

const RAW_COMPANY = {
  razao_social: 'ACME LTDA',
  nome_fantasia: 'ACME',
  opcao_pelo_simples: true,
  descricao_situacao_cadastral: 'ATIVA',
  uf: 'AM',
  municipio: 'MANAUS',
  logradouro: 'RUA DOS ANDRADAS',
  codigo_municipio_ibge: 1302603,
}

beforeEach(() => {
  invoke.mockReset()
  browser.configured = true
})

describe('lookupCompany', () => {
  it('asks the lookup function for the CNPJ digits and normalizes the Receita data', async () => {
    invoke.mockResolvedValue({ data: { ok: true, data: RAW_COMPANY }, error: null })

    const result = await lookupCompany('11.222.333/0001-81')

    expect(invoke).toHaveBeenCalledWith('lookup', {
      body: { kind: 'cnpj', taxId: '11222333000181' },
    })
    expect(result).toMatchObject({
      ok: true,
      data: {
        legalName: 'ACME LTDA',
        tradeName: 'ACME',
        profile: { taxId: '11222333000181', taxRegime: 'simples_nacional' },
        address: { state: 'AM', city: 'MANAUS', cityIbgeCode: '1302603' },
      },
    })
  })

  it.each([
    ['invalid', 'CNPJ inválido.'],
    ['not_found', 'CNPJ não encontrado.'],
    ['upstream', 'Falha na consulta do CNPJ.'],
    ['rate_limited', 'Muitas consultas seguidas. Aguarde um minuto e tente de novo.'],
  ])('translates %s into a message for the user', async (error, message) => {
    invoke.mockResolvedValue({ data: { ok: false, error }, error: null })
    expect(await lookupCompany('11222333000181')).toEqual({ ok: false, error: message })
  })

  it('has no message when the function could not be reached', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('FunctionsFetchError') })
    expect(await lookupCompany('11222333000181')).toEqual({ ok: false, error: null })
  })

  it('has no message when Supabase is not configured', async () => {
    browser.configured = false
    expect(await lookupCompany('11222333000181')).toEqual({ ok: false, error: null })
    expect(invoke).not.toHaveBeenCalled()
  })
})

describe('lookupPostalCode', () => {
  it('returns the address of the CEP', async () => {
    const address = {
      postalCode: '01310100',
      state: 'SP',
      city: 'São Paulo',
      neighborhood: 'Bela Vista',
      street: 'Avenida Paulista',
    }
    invoke.mockResolvedValue({ data: { ok: true, data: address }, error: null })

    expect(await lookupPostalCode('01310100')).toEqual({ ok: true, data: address })
    expect(invoke).toHaveBeenCalledWith('lookup', {
      body: { kind: 'postal_code', postalCode: '01310100' },
    })
  })

  it('translates a missing CEP and rejects an unexpected answer', async () => {
    invoke.mockResolvedValueOnce({ data: { ok: false, error: 'not_found' }, error: null })
    expect(await lookupPostalCode('99999999')).toEqual({ ok: false, error: 'CEP não encontrado.' })

    invoke.mockResolvedValueOnce({ data: { ok: true, data: { city: 1 } }, error: null })
    expect(await lookupPostalCode('01310100')).toEqual({ ok: false, error: null })
  })
})
