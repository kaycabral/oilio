import type { Unit, UnitFiscal } from '@/domain'
import type { FiscalSettingsData } from '@/features/fiscal/adapters/load-fiscal-settings'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FiscalSettingsPanel } from './FiscalSettingsPanel'

vi.mock('@/features/fiscal/adapters/nfce.actions', () => ({
  saveNfceSettings: vi.fn(),
  uploadNfceCertificate: vi.fn(),
  checkNfceRegistry: vi.fn(),
  saveNfceRetailSettings: vi.fn(),
  voidNfceNumbers: vi.fn(),
}))
vi.mock('@/features/fiscal/adapters/nfe.actions', () => ({
  saveNfeSettings: vi.fn(),
  setNfeContingency: vi.fn(),
  voidNfeNumbers: vi.fn(),
  saveDifalRate: vi.fn(),
}))
vi.mock('@/features/fiscal/adapters/nfse.actions', () => ({ saveNfseSettings: vi.fn() }))
vi.mock('@/features/company/adapters/formalize.actions', () => ({ formalizeUnit: vi.fn() }))
vi.mock('@/shared/lookup/lookup', () => ({ lookupCompany: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const COMPANY: UnitFiscal = {
  kind: 'company',
  taxId: '40148980000199',
  companyProfile: {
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
  formalizedAt: '2026-06-18T00:00:00.000Z',
}

function unit(fiscal: UnitFiscal): Unit {
  return {
    id: 'u1',
    orgId: 't1',
    name: 'Centro',
    slug: 'centro',
    mobile: '5511999990000',
    email: null,
    address: {
      postalCode: '01310-100',
      state: 'SP',
      city: 'São Paulo',
      neighborhood: 'Bela Vista',
      street: 'Av. Paulista',
      number: '1000',
      complement: null,
    },
    timezone: 'America/Sao_Paulo',
    agenda: {
      mode: 'fixed',
      businessHours: {
        monday: null,
        tuesday: null,
        wednesday: null,
        thursday: null,
        friday: null,
        saturday: null,
        sunday: null,
      },
    },
    archivedAt: null,
    fiscal,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const HINTS = { regime: null, cityIbgeCode: '3550308', internalIcmsRate: 18 }

function data(fiscal: UnitFiscal, canManage = true): FiscalSettingsData {
  return {
    unit: {
      unit: unit(fiscal),
      taxIdentity: null,
      nfce: null,
      nfe: null,
      nfse: null,
      hints: HINTS,
    },
    difalRates: [{ state: 'RJ', internalRate: 20, fcpRate: 2, custom: false }],
    canManage,
  }
}

function renderPanel(value: FiscalSettingsData, tab: 'unit' | 'registry' = 'unit') {
  const onTabChange = vi.fn()
  render(
    <FiscalSettingsPanel data={value} tab={tab} onTabChange={onTabChange} onChanged={vi.fn()} />,
  )
  return { onTabChange }
}

describe('FiscalSettingsPanel', () => {
  it('opens a formalized unit on what is missing to issue, then each kind of invoice', () => {
    renderPanel(data(COMPANY))
    expect(screen.getByText('Para emitir, falta')).toBeInTheDocument()
    expect(screen.getByText('Certificado digital A1', { selector: 'h3' })).toBeInTheDocument()
    expect(screen.getByText('NFC-e (cupom fiscal)')).toBeInTheDocument()
    expect(screen.getByText('NF-e (nota de produto)')).toBeInTheDocument()
    expect(screen.getByText('NFS-e (nota de serviço)')).toBeInTheDocument()
    expect(screen.getByText('Identidade fiscal')).toBeInTheDocument()
  })

  it('lets the certificate password be revealed and keeps field help behind info icons', async () => {
    renderPanel(data(COMPANY))
    const password = screen.getByLabelText('Senha do certificado')
    expect(password).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('Inscrição Estadual')).toHaveAccessibleDescription(
      'Está no cadastro da empresa na SEFAZ; a contabilidade sabe o número.',
    )
  })

  it('offers to formalize an informal unit to whoever manages the team', () => {
    renderPanel(data({ kind: 'informal' }))
    expect(screen.getByText('Formalizar unidade')).toBeInTheDocument()
    expect(screen.getByLabelText('CNPJ')).toBeInTheDocument()
  })

  it('tells a read-only member the unit has no CNPJ yet', () => {
    renderPanel(data({ kind: 'informal' }, false))
    expect(screen.queryByLabelText('CNPJ')).not.toBeInTheDocument()
    expect(screen.getByText(/ainda não tem CNPJ/)).toBeInTheDocument()
  })

  it('says when no unit is active', () => {
    renderPanel({ unit: null, difalRates: [], canManage: true })
    expect(screen.getByText('Nenhuma unidade selecionada.')).toBeInTheDocument()
  })

  it('keeps the business-wide DIFAL rates in their own tab', async () => {
    const { onTabChange } = renderPanel(data(COMPANY), 'registry')
    expect(screen.getByText('Valem para todas as unidades do negócio.')).toBeInTheDocument()
    expect(screen.getByLabelText('Alíquota interna de RJ (%)')).toHaveValue('20')
    await userEvent.click(screen.getByRole('tab', { name: 'Esta unidade' }))
    expect(onTabChange).toHaveBeenCalledWith('unit')
  })
})
