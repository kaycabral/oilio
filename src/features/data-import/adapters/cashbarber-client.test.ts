import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CashBarberError,
  fetchCashBarberCustomerDetails,
  fetchCashBarberCustomerList,
  loginCashBarber,
} from './cashbarber-client'

vi.mock('server-only', () => ({}))

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubFetch(handler: (url: string, init: RequestInit) => Response) {
  const fn = vi.fn((input: string, init: RequestInit) => Promise.resolve(handler(input, init)))
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
})

async function loginReason(): Promise<string> {
  try {
    await loginCashBarber('dono@barbearia.com', 'segredo')
    return 'ok'
  } catch (error) {
    return error instanceof CashBarberError ? error.reason : 'other'
  }
}

describe('loginCashBarber', () => {
  it('logs in as the business panel and returns the token', async () => {
    const fetchFn = stubFetch(() => json(200, { token: 'tok' }))
    expect(await loginCashBarber('dono@barbearia.com', 'segredo')).toBe('tok')
    const [url, init] = fetchFn.mock.calls[0] ?? []
    expect(url).toBe('https://api.cashbarber.com.br/api/auth/login')
    expect(init?.headers).toMatchObject({ 'X-Context': 'painel' })
  })

  it('reports wrong credentials', async () => {
    stubFetch(() => json(401, { message: 'Credenciais inválidas' }))
    expect(await loginReason()).toBe('invalid_credentials')
  })

  it('reports an account that asks for a second factor', async () => {
    stubFetch(() => json(200, { mfa_required: true }))
    expect(await loginReason()).toBe('second_factor')
  })

  it('reports an account that must change its password', async () => {
    stubFetch(() => json(200, { password_expired: true }))
    expect(await loginReason()).toBe('password_change')
  })

  it('reports the service as unavailable when it fails', async () => {
    stubFetch(() => json(500, {}))
    expect(await loginReason()).toBe('unavailable')
  })
})

describe('reading customers', () => {
  it('reads the list once and the detail only of the customers asked for, read-only', async () => {
    const fetchFn = stubFetch((url) => {
      if (url.endsWith('/clientes/list-all')) {
        return json(200, [
          { id: 1, cli_name: 'Maria' },
          { id: 2, cli_name: 'João' },
        ])
      }
      return json(200, { data: { id: 1, cli_name: 'Maria', cli_cep: '69000-000' } })
    })
    const list = await fetchCashBarberCustomerList('tok')
    expect(list).toHaveLength(2)
    const first = list.slice(0, 1)
    expect(await fetchCashBarberCustomerDetails('tok', first)).toEqual([
      { id: 1, cli_name: 'Maria', cli_cep: '69000-000' },
    ])
    expect(fetchFn).toHaveBeenCalledTimes(2)
    for (const [, init] of fetchFn.mock.calls) {
      expect(init.method).toBe('GET')
      expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' })
    }
  })
})
