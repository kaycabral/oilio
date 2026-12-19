import type { NfseSettings } from '@/domain'
import { lookupIssRate } from '@/features/fiscal/adapters/iss-rate-lookup'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NfseSettingsSection } from './NfseSettingsSection'

vi.mock('@/features/fiscal/adapters/nfse.actions', () => ({ saveNfseSettings: vi.fn() }))
vi.mock('@/features/fiscal/adapters/iss-rate-lookup', () => ({ lookupIssRate: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const lookup = vi.mocked(lookupIssRate)

function settings(overrides: Partial<NfseSettings> = {}): NfseSettings {
  return {
    unitId: 'u1',
    enabled: true,
    environment: 'homologation',
    municipalRegistration: null,
    cityIbgeCode: '1302603',
    series: 1,
    nextNumber: 1,
    defaultNationalCode: '060101',
    defaultNbs: null,
    issRate: 0,
    simplesTaxRate: null,
    specialRegime: 0,
    ibsCbs: false,
    operationCode: '100301',
    defaultIbsCbsCst: '000',
    defaultIbsCbsClassification: '000001',
    ...overrides,
  }
}

async function showSection(value: NfseSettings, hasCertificate = true) {
  render(
    <NfseSettingsSection
      orgId="t1"
      unitId="u1"
      settings={value}
      hasCertificate={hasCertificate}
      suggestedCityIbgeCode={null}
      canManage
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Tributação e códigos do serviço' }))
  return screen.getByLabelText<HTMLInputElement>(/Alíquota do ISS/, { selector: 'input' })
}

const FOUND = {
  status: 'found' as const,
  agreement: true,
  rates: [{ municipalCode: '100', description: 'Barbearia', rate: 5 }],
}

describe('NfseSettingsSection ISS lookup', () => {
  beforeEach(() => lookup.mockReset())

  it('prefills an empty ISS rate with the municipality rate', async () => {
    lookup.mockResolvedValue(FOUND)
    const input = await showSection(settings())
    await waitFor(() => expect(input.value).toBe('5'))
    expect(lookup).toHaveBeenCalledWith({
      orgId: 't1',
      unitId: 'u1',
      cityIbgeCode: '1302603',
      nationalCode: '060101',
    })
    expect(screen.getByText(/informa ISS de 5%/)).toBeTruthy()
  })

  it('keeps a saved rate and offers the suggestion', async () => {
    lookup.mockResolvedValue(FOUND)
    const input = await showSection(settings({ issRate: 3 }))
    const use = await screen.findByRole('button', { name: 'Usar 5%' })
    expect(input.value).toBe('3')
    await userEvent.click(use)
    expect(input.value).toBe('5')
  })

  it('keeps manual entry when the lookup fails or cannot run', async () => {
    lookup.mockResolvedValue(null)
    const input = await showSection(settings())
    await waitFor(() => expect(lookup).toHaveBeenCalled())
    expect(input.value).toBe('0')
    await userEvent.clear(input)
    await userEvent.type(input, '2')
    expect(input.value).toBe('2')
  })

  it('does not ask without a certificate', async () => {
    await showSection(settings(), false)
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(lookup).not.toHaveBeenCalled()
  })
})
