import type { NfceSettings } from '@/domain'
import { saveDerivedTaxation } from '@/features/fiscal/adapters/nfce.actions'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DerivedTaxationSection } from './DerivedTaxationSection'

vi.mock('@/features/fiscal/adapters/nfce.actions', () => ({ saveDerivedTaxation: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const SETTINGS: NfceSettings = {
  unitId: 'u1',
  enabled: true,
  environment: 'production',
  stateRegistration: '041000013',
  cityIbgeCode: '1302603',
  series: 1,
  nextNumber: 1,
  cscId: null,
  certificateCnpj: null,
  certificateNotAfter: null,
  defaultCfop: '5102',
  defaultCsosn: '102',
  defaultPisCofinsCst: '49',
  defaultIcmsCst: '00',
  defaultIcmsRate: 0,
  defaultPisRate: 0,
  defaultCofinsRate: 0,
  defaultIbsCbsCst: '000',
  defaultIbsCbsClassification: '000001',
  simplesIbsCbs: false,
  buyerIdThresholdCents: 0,
  scaleCodeLength: 5,
  scaleValue: 'price',
  offlineContingency: false,
  autoIssue: false,
  registryCheck: null,
}

describe('DerivedTaxationSection', () => {
  it('stays out until the NFC-e is configured', () => {
    const { container } = render(
      <DerivedTaxationSection unitId="u1" settings={null} regime="mei" canManage />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('takes the Simples regime from the CNPJ and posts the switch, off by default', async () => {
    vi.mocked(saveDerivedTaxation).mockClear().mockResolvedValue({ ok: true, message: 'ok' })
    render(
      <DerivedTaxationSection
        unitId="u1"
        settings={SETTINGS}
        regime="simples_nacional"
        canManage
      />,
    )
    const toggle = screen.getByRole('switch', {
      name: /Calcular a tributação dos produtos na emissão/,
    })
    expect(toggle).not.toBeChecked()
    expect(screen.getByText(/Regime: Simples Nacional, pelos dados públicos do CNPJ/)).toBeVisible()
    expect(screen.queryByLabelText('Regime tributário')).not.toBeInTheDocument()
    await userEvent.click(toggle)
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    const posted = vi.mocked(saveDerivedTaxation).mock.calls[0]?.[0]
    expect(posted?.get('derivedTaxation')).toBe('on')
    expect(posted?.get('unitId')).toBe('u1')
  })

  it('asks Lucro Presumido or Real outside the Simples', () => {
    render(
      <DerivedTaxationSection
        unitId="u1"
        settings={{ ...SETTINGS, derivedTaxation: true, normalRegime: 'real' }}
        regime="other"
        canManage
      />,
    )
    expect(screen.getByRole('switch', { name: /Calcular a tributação/ })).toBeChecked()
    expect(screen.getByLabelText('Regime tributário')).toHaveTextContent('Lucro Real')
  })
})
