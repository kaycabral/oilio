import type { NfceSettings, Unit, UnitFiscal } from '@/domain'
import type { FiscalSettingsData } from '@/features/fiscal/adapters/load-fiscal-settings'
import { saveNfceSettings } from '@/features/fiscal/adapters/nfce.actions'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FiscalSettingsPanel } from './FiscalSettingsPanel'

vi.mock('@/features/fiscal/adapters/nfce.actions', () => ({
  saveNfceSettings: vi.fn(),
  uploadNfceCertificate: vi.fn(),
  checkNfceRegistry: vi.fn(),
  saveNfceRetailSettings: vi.fn(),
  saveDerivedTaxation: vi.fn(),
  voidNfceNumbers: vi.fn(),
}))
vi.mock('@/features/fiscal/adapters/nfe.actions', () => ({
  saveNfeSettings: vi.fn(),
  setNfeContingency: vi.fn(),
  voidNfeNumbers: vi.fn(),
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
      productsWithoutNcm: 0,
      hints: HINTS,
    },
    canManage,
  }
}

function renderPanel(value: FiscalSettingsData) {
  render(<FiscalSettingsPanel data={value} onChanged={vi.fn()} />)
}

function withRegime(regime: 'simples_nacional' | 'other'): FiscalSettingsData {
  const value = data(COMPANY)
  if (!value.unit) throw new Error('unit missing')
  return { ...value, unit: { ...value.unit, hints: { ...HINTS, regime } } }
}

async function submitNfce(): Promise<FormData> {
  vi.mocked(saveNfceSettings).mockClear().mockResolvedValue({ ok: true })
  const [save] = screen.getAllByRole('button', { name: 'Salvar' })
  if (!save) throw new Error('save missing')
  await userEvent.click(save)
  const posted = vi.mocked(saveNfceSettings).mock.calls[0]?.[0]
  if (!posted) throw new Error('nothing posted')
  return posted
}

describe('FiscalSettingsPanel disclosure', () => {
  it('shows only the switch and a summary while an invoice kind is off, and its fields once on', async () => {
    renderPanel(data(COMPANY))
    expect(screen.getByText(/Ligue para emitir nota de serviço/)).toBeVisible()
    expect(screen.getByLabelText('Inscrição Municipal')).not.toBeVisible()
    await userEvent.click(screen.getByRole('switch', { name: 'Emitir NFS-e nesta unidade' }))
    expect(screen.getByLabelText('Inscrição Municipal')).toBeVisible()
    expect(screen.queryByText(/Ligue para emitir nota de serviço/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Código NBS padrão')).not.toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Tributação e códigos do serviço' }))
    expect(screen.getByLabelText('Código NBS padrão')).toBeVisible()
  })

  it('posts every NFC-e field even while it is collapsed', async () => {
    renderPanel(data(COMPANY))
    const posted = await submitNfce()
    expect(posted.get('cityIbgeCode')).toBe('3550308')
    expect(posted.get('defaultCfop')).toBe('5102')
    expect(posted.get('defaultIbsCbsCst')).toBe('000')
  })

  it('derives the Simples Nacional taxation without asking for it', async () => {
    renderPanel(withRegime('simples_nacional'))
    expect(screen.queryByLabelText(/CFOP/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Código IBGE do município')).not.toBeInTheDocument()
    const posted = await submitNfce()
    expect(posted.get('defaultCsosn')).toBe('102')
    expect(posted.get('defaultPisCofinsCst')).toBe('49')
    expect(posted.get('simplesIbsCbs')).toBe('on')
    expect(posted.get('cityIbgeCode')).toBe('3550308')
    expect(posted.get('series')).toBe('1')
  })

  it('derives the normal regime taxation from the state rate', async () => {
    renderPanel(withRegime('other'))
    const posted = await submitNfce()
    expect(posted.get('defaultIcmsCst')).toBe('00')
    expect(posted.get('defaultIcmsRate')).toBe('18')
    expect(posted.get('defaultPisRate')).toBe('0.65')
    expect(posted.get('simplesIbsCbs')).toBeNull()
  })

  it('asks for the IBGE code only when the address does not give it', () => {
    const value = withRegime('simples_nacional')
    if (!value.unit) throw new Error('unit missing')
    renderPanel({ ...value, unit: { ...value.unit, hints: { ...HINTS, cityIbgeCode: null } } })
    expect(screen.getAllByLabelText('Código IBGE do município').length).toBeGreaterThan(0)
  })

  it('picks the A1 certificate in a Portuguese drop zone that submits with the form', async () => {
    renderPanel(data(COMPANY))
    const input = screen.getByLabelText<HTMLInputElement>('Arquivo do certificado A1')
    const certificate = new File(['x'], 'empresa.pfx')
    await userEvent.upload(input, certificate)
    expect(screen.getByText('empresa.pfx')).toBeInTheDocument()
    expect(input).toHaveAttribute('name', 'certificate')
    expect(input.files?.[0]).toBe(certificate)
  })
})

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
      'A Inscrição Estadual da empresa. Peça à contabilidade se não souber.',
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
    renderPanel({ unit: null, canManage: true })
    expect(screen.getByText('Nenhuma unidade selecionada.')).toBeInTheDocument()
  })

  it('asks nothing about DIFAL rates: they come from the maintained table', () => {
    renderPanel(data(COMPANY))
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Alíquota interna de/)).not.toBeInTheDocument()
  })

  it('shows when the SEFAZ registry was checked, with no button to start it', () => {
    const value = data(COMPANY)
    if (!value.unit) throw new Error('unit missing')
    const nfce: NfceSettings = {
      unitId: 'u1',
      enabled: false,
      environment: 'homologation',
      stateRegistration: '041000013',
      cityIbgeCode: '3550308',
      series: 1,
      nextNumber: 1,
      cscId: null,
      certificateCnpj: '40148980000199',
      certificateNotAfter: '2099-06-01T00:00:00Z',
      defaultCfop: '5102',
      defaultCsosn: '102',
      defaultPisCofinsCst: '49',
      defaultIcmsCst: '00',
      defaultIcmsRate: 0,
      defaultPisRate: 0,
      defaultCofinsRate: 0,
      defaultIbsCbsCst: '000',
      defaultIbsCbsClassification: '000001',
      simplesIbsCbs: true,
      buyerIdThresholdCents: 0,
      scaleCodeLength: 5,
      scaleValue: 'price',
      offlineContingency: false,
      autoIssue: false,
      registryCheck: { status: 'not_found', checkedAt: '2026-12-16T15:00:00Z' },
    }
    renderPanel({ ...value, unit: { ...value.unit, nfce } })
    expect(screen.getByText('Conferido na SEFAZ em 16/12.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conferir de novo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conferir na SEFAZ' })).not.toBeInTheDocument()
  })
})
