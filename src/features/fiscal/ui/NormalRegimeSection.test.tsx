import type { NfceSettings } from '@/domain'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { NormalRegimeSection } from './NormalRegimeSection'

vi.mock('@/features/fiscal/adapters/nfce.actions', () => ({ saveNormalRegime: vi.fn() }))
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

describe('NormalRegimeSection', () => {
  it('stays out until the NFC-e is configured', () => {
    const { container } = render(
      <NormalRegimeSection unitId="u1" settings={null} regime="mei" canManage />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('stays out for the Simples, whose taxation needs no regime', () => {
    const { container } = render(
      <NormalRegimeSection unitId="u1" settings={SETTINGS} regime="simples_nacional" canManage />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('blocks issuing with a clear message until Lucro Presumido or Real is told', () => {
    render(<NormalRegimeSection unitId="u1" settings={SETTINGS} regime="other" canManage />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      /As notas desta unidade não saem até o regime ser informado/,
    )
  })

  it('shows the told regime without the block', () => {
    render(
      <NormalRegimeSection
        unitId="u1"
        settings={{ ...SETTINGS, normalRegime: 'real' }}
        regime="other"
        canManage
      />,
    )
    expect(screen.getByLabelText('Regime tributário')).toHaveTextContent('Lucro Real')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
