import type { CompanyLookup } from '@/shared/company/company-lookup'
import type { Lookup } from '@/shared/lookup/lookup'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormalizeFlow } from './FormalizeFlow'

type FormalizeResult = { ok: true } | { ok: false; error: string }
const formalizeUnit = vi.fn<(fd: FormData) => Promise<FormalizeResult>>()

vi.mock('@/features/company/adapters/formalize.actions', () => ({
  formalizeUnit: (fd: FormData): Promise<FormalizeResult> => formalizeUnit(fd),
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))

const lookupCompany = vi.fn<(taxId: string) => Promise<Lookup<CompanyLookup>>>()
vi.mock('@/shared/lookup/lookup', () => ({
  lookupCompany: (taxId: string) => lookupCompany(taxId),
}))

const LOOKUP_BODY: Omit<CompanyLookup, 'address'> = {
  profile: {
    taxId: '40148980000199',
    isMei: false,
    taxRegime: 'simples_nacional',
    primaryActivity: { code: '6201501', description: 'Desenvolvimento de software' },
    secondaryActivities: [],
    companySize: 'micro',
    legalNature: 'Sociedade Empresária Limitada',
    registrationStatus: 'ATIVA',
    shareCapital: 1000,
    activityStartedAt: '2020-12-17',
  },
  legalName: 'CABRAL TECNOLOGIA LTDA',
  tradeName: 'CABRAL TECH',
}

const UNIT_ADDRESS = {
  postalCode: '01310100',
  state: 'SP',
  city: 'São Paulo',
  neighborhood: 'Bela Vista',
  street: 'Avenida Paulista',
  number: '1000',
  complement: null,
}

const RECEITA_ADDRESS = {
  postalCode: '69005070',
  state: 'AM',
  city: 'MANAUS',
  neighborhood: 'CENTRO',
  street: 'RUA DOS ANDRADAS',
  number: '10',
  complement: null,
}

async function reviewWith(address: typeof RECEITA_ADDRESS | null, unitAddress = UNIT_ADDRESS) {
  mockLookupOnce({ ...LOOKUP_BODY, address })
  formalizeUnit.mockResolvedValue({ ok: true })
  render(<FormalizeFlow unitId="u1" unitAddress={unitAddress} />)
  fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '40148980000199' } })
  fireEvent.click(screen.getByRole('button', { name: 'Consultar CNPJ' }))
  await screen.findByText('Confira os dados da Receita')
}

async function submitted(): Promise<FormData | undefined> {
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar e formalizar' }))
  await waitFor(() => expect(formalizeUnit).toHaveBeenCalledTimes(1))
  return formalizeUnit.mock.calls[0]?.[0]
}

function mockLookupOnce(data: Omit<CompanyLookup, 'address'> & Partial<CompanyLookup>): void {
  lookupCompany.mockResolvedValueOnce({ ok: true, data: { address: null, ...data } })
}

beforeEach(() => {
  formalizeUnit.mockReset()
  lookupCompany.mockReset()
})

describe('FormalizeFlow (brief 0048 AC-07/AC-08)', () => {
  it('renders the CNPJ CTA empty-state and masks input as the owner types', () => {
    render(<FormalizeFlow unitId="u1" unitAddress={UNIT_ADDRESS} />)
    expect(screen.getByText('Formalizar unidade')).toBeInTheDocument()
    const input = screen.getByLabelText('CNPJ')
    fireEvent.change(input, { target: { value: '40148980000199' } })
    expect(input).toHaveValue('40.148.980/0001-99')
  })

  it('keeps the lookup button disabled until the CNPJ has 14 digits', () => {
    render(<FormalizeFlow unitId="u1" unitAddress={UNIT_ADDRESS} />)
    const button = screen.getByRole('button', { name: 'Consultar CNPJ' })
    expect(button).toBeDisabled()
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '40148980000199' } })
    expect(button).toBeEnabled()
  })

  it('lookup → review shows razão social / fantasia before confirming', async () => {
    mockLookupOnce(LOOKUP_BODY)
    render(<FormalizeFlow unitId="u1" unitAddress={UNIT_ADDRESS} />)
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '40148980000199' } })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar CNPJ' }))

    expect(await screen.findByText('Confira os dados da Receita')).toBeInTheDocument()
    expect(screen.getByText('CABRAL TECNOLOGIA LTDA')).toBeInTheDocument()
    expect(screen.getByText('CABRAL TECH')).toBeInTheDocument()
    expect(screen.getByText('Simples Nacional')).toBeInTheDocument()
  })

  it('confirm submits the looked-up data to the action', async () => {
    mockLookupOnce(LOOKUP_BODY)
    formalizeUnit.mockResolvedValue({ ok: true })
    render(<FormalizeFlow unitId="u1" unitAddress={UNIT_ADDRESS} />)
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '40148980000199' } })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar CNPJ' }))
    await screen.findByText('Confira os dados da Receita')

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar e formalizar' }))
    await waitFor(() => expect(formalizeUnit).toHaveBeenCalledTimes(1))
    const fd = formalizeUnit.mock.calls[0]?.[0]
    expect(fd?.get('unitId')).toBe('u1')
    expect(fd?.get('taxId')).toBe('40148980000199')
    expect(fd?.get('legalName')).toBe('CABRAL TECNOLOGIA LTDA')
  })

  it('surfaces a lookup error and stays on the input step', async () => {
    lookupCompany.mockResolvedValueOnce({ ok: false, error: 'CNPJ não encontrado.' })
    render(<FormalizeFlow unitId="u1" unitAddress={UNIT_ADDRESS} />)
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '40148980000199' } })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar CNPJ' }))
    expect(await screen.findByText('CNPJ não encontrado.')).toBeInTheDocument()
    expect(screen.queryByText('Confira os dados da Receita')).toBeNull()
  })

  it('cancel from review returns to the input step', async () => {
    mockLookupOnce(LOOKUP_BODY)
    render(<FormalizeFlow unitId="u1" unitAddress={UNIT_ADDRESS} />)
    fireEvent.change(screen.getByLabelText('CNPJ'), { target: { value: '40148980000199' } })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar CNPJ' }))
    await screen.findByText('Confira os dados da Receita')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByText('Formalizar unidade')).toBeInTheDocument()
  })

  it('warns and offers the Receita address when the unit is in another state', async () => {
    await reviewWith(RECEITA_ADDRESS)
    expect(screen.getByText(/não é do mesmo município e UF do CNPJ/)).toBeInTheDocument()
    expect(screen.getByLabelText('Usar o endereço da Receita nesta unidade')).toBeChecked()
    const fd = await submitted()
    expect(fd?.get('useReceitaAddress')).toBe('on')
    const raw = fd?.get('address')
    expect(typeof raw === 'string' ? JSON.parse(raw) : raw).toEqual(RECEITA_ADDRESS)
  })

  it('keeps the unit address when the owner turns the offer off', async () => {
    await reviewWith(RECEITA_ADDRESS)
    fireEvent.click(screen.getByLabelText('Usar o endereço da Receita nesta unidade'))
    const fd = await submitted()
    expect(fd?.get('useReceitaAddress')).toBeNull()
  })

  it('does not warn nor preselect when the unit is already in the same city', async () => {
    await reviewWith(RECEITA_ADDRESS, { ...UNIT_ADDRESS, state: 'AM', city: 'Manaus' })
    expect(screen.queryByText(/não é do mesmo município e UF do CNPJ/)).toBeNull()
    expect(screen.getByLabelText('Usar o endereço da Receita nesta unidade')).not.toBeChecked()
  })

  it('hides the offer when the Receita has no address', async () => {
    await reviewWith(null)
    expect(screen.queryByLabelText('Usar o endereço da Receita nesta unidade')).toBeNull()
  })
})
