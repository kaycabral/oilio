import type { NfseDocument } from '@/domain'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderNfsePanel } from './OrderNfsePanel'

const replaceNfse = vi.hoisted(() =>
  vi.fn<(formData: FormData) => Promise<{ ok: true; message?: string }>>(),
)

vi.mock('@/features/fiscal/adapters/nfse.actions', () => ({
  issueNfse: vi.fn(),
  cancelNfse: vi.fn(),
  replaceNfse,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const issued: NfseDocument = {
  id: 'doc-1',
  orderId: 'ord-1',
  environment: 'homologation',
  series: 1,
  number: 7,
  status: 'issued',
  accessKey: '1'.repeat(50),
  statusMessage: null,
  issuedAt: '2026-12-20T12:00:00.000Z',
  cancelledAt: null,
  danfseUrl: null,
  replacesId: null,
  customerTaxId: '00000000000191',
  customerName: 'Empresa Teste',
  amountCents: 1000,
  createdAt: '2026-12-20T12:00:00.000Z',
}

describe('OrderNfsePanel replacement', () => {
  beforeEach(() => {
    replaceNfse.mockReset()
    replaceNfse.mockResolvedValue({ ok: true, message: 'NFS-e substituída' })
  })

  it('reuses the taker of the replaced NFS-e by default', async () => {
    const user = userEvent.setup()
    render(<OrderNfsePanel orderId="ord-1" documents={[issued]} canCharge />)

    await user.click(screen.getByRole('button', { name: 'Substituir' }))
    expect(screen.getByLabelText('CPF ou CNPJ do cliente (opcional)')).toHaveValue('00000000000191')
    expect(screen.getByLabelText('Nome ou razão social do cliente')).toHaveValue('Empresa Teste')

    await user.type(screen.getByLabelText('Motivo'), 'Valor do serviço corrigido')
    await user.click(screen.getAllByRole('button', { name: 'Substituir' }).at(-1)!)

    await waitFor(() => expect(replaceNfse).toHaveBeenCalledTimes(1))
    const sent = replaceNfse.mock.calls[0]![0]
    expect(Object.fromEntries(sent)).toEqual({
      orderId: 'ord-1',
      documentId: 'doc-1',
      description: 'Valor do serviço corrigido',
      customerTaxId: '00000000000191',
      customerName: 'Empresa Teste',
    })
  })

  it('lets the taker be edited before replacing', async () => {
    const user = userEvent.setup()
    render(
      <OrderNfsePanel
        orderId="ord-1"
        documents={[{ ...issued, customerTaxId: null, customerName: null }]}
        canCharge
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Substituir' }))
    expect(screen.queryByLabelText('Nome ou razão social do cliente')).toBeNull()
    await user.type(screen.getByLabelText('CPF ou CNPJ do cliente (opcional)'), '12345678909')
    await user.type(screen.getByLabelText('Nome ou razão social do cliente'), 'Maria da Silva')
    await user.type(screen.getByLabelText('Motivo'), 'Cliente informado depois')
    await user.click(screen.getAllByRole('button', { name: 'Substituir' }).at(-1)!)

    await waitFor(() => expect(replaceNfse).toHaveBeenCalledTimes(1))
    const sent = replaceNfse.mock.calls[0]![0]
    expect(sent.get('customerTaxId')).toBe('12345678909')
    expect(sent.get('customerName')).toBe('Maria da Silva')
  })
})
