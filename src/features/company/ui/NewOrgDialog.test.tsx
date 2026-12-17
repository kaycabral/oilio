import type { CreateOrgResult } from '@/features/onboarding/adapters/onboarding.actions'
import type { OrgContextValue } from '@/shared/org/org-context'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NewOrgDialog } from './NewOrgDialog'

const createOrg = vi.fn<(fd: FormData) => Promise<CreateOrgResult>>()
vi.mock('@/features/onboarding/adapters/onboarding.actions', () => ({
  createOrg: (fd: FormData) => createOrg(fd),
}))

const setActiveOrg = vi.fn<(orgId: string) => Promise<void>>()
vi.mock('@/shared/org/org-context', () => ({
  useOrg: (): Pick<OrgContextValue, 'setActiveOrg'> => ({ setActiveOrg }),
}))

beforeEach(() => {
  createOrg.mockReset()
  setActiveOrg.mockReset()
  setActiveOrg.mockResolvedValue(undefined)
})

function OpenDialog() {
  const [open, setOpen] = useState(true)
  return <NewOrgDialog open={open} onOpenChange={setOpen} />
}

function openDialog() {
  render(<OpenDialog />)
}

function fillForm() {
  fireEvent.input(screen.getByLabelText('Nome do negócio'), {
    target: { value: 'Barbearia Nova' },
  })
  const select = screen
    .getAllByRole('combobox', { hidden: true })
    .find((el) => el instanceof HTMLSelectElement)
  if (select) fireEvent.change(select, { target: { value: 'barbershop' } })
}

function submitForm() {
  fillForm()
  const submit = screen.getByRole('button', { name: /Criar negócio/i })
  const form = submit instanceof HTMLButtonElement ? submit.form : null
  expect(form).not.toBeNull()
  expect(submit).toBeEnabled()
  fireEvent.submit(form ?? submit)
}

describe('NewOrgDialog — smooth context switch on create (Fix 1)', () => {
  it('on success sets the new org active and closes — no navigation', async () => {
    createOrg.mockResolvedValue({ ok: true, orgId: 'org-new' })
    openDialog()
    expect(screen.getByText('Novo negócio')).toBeInTheDocument()

    submitForm()

    await waitFor(() => expect(setActiveOrg).toHaveBeenCalledWith('org-new'))
    await waitFor(() => expect(screen.queryByText('Novo negócio')).not.toBeInTheDocument())
  })

  it('hands the landing to onCreated before switching, so the switch revalidates the landing page', async () => {
    const calls: string[] = []
    createOrg.mockResolvedValue({ ok: true, orgId: 'org-new' })
    setActiveOrg.mockImplementation(() => {
      calls.push('setActiveOrg')
      return Promise.resolve()
    })
    render(<NewOrgDialog open onOpenChange={() => {}} onCreated={() => calls.push('onCreated')} />)

    submitForm()

    await waitFor(() => expect(calls).toEqual(['onCreated', 'setActiveOrg']))
  })

  it('on failure shows the error and never switches org', async () => {
    createOrg.mockResolvedValue({ ok: false, error: 'Boom' })
    openDialog()

    submitForm()

    expect(await screen.findByText('Boom')).toBeInTheDocument()
    expect(setActiveOrg).not.toHaveBeenCalled()
  })
})
