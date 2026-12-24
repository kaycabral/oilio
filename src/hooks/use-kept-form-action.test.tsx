import { formString } from '@/shared/form-data'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useKeptFormAction } from './use-kept-form-action'

type Result = { ok: boolean; saved?: string }

function Harness({ submit }: { submit: (formData: FormData) => Promise<Result> }) {
  const { state, pending, formProps } = useKeptFormAction(submit, { ok: true })
  return (
    <form {...formProps} aria-label="harness">
      <input aria-label="series" name="series" defaultValue="1" />
      <button type="submit" name="intent" value="save" disabled={pending}>
        Salvar
      </button>
      <output aria-label="saved">{state.saved ?? ''}</output>
    </form>
  )
}

describe('useKeptFormAction', () => {
  it('keeps the typed value after the action settles, with the submitter in the form data', async () => {
    const submit = vi.fn((formData: FormData) =>
      Promise.resolve({
        ok: true,
        saved: `${formString(formData, 'series')}:${formString(formData, 'intent')}`,
      }),
    )
    render(<Harness submit={submit} />)
    const input = screen.getByLabelText('series')

    await userEvent.clear(input)
    await userEvent.type(input, '2')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(screen.getByLabelText('saved')).toHaveTextContent('2:save'))
    expect(input).toHaveValue('2')
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeEnabled()
  })

  it('ends pending when a resubmission returns the same state', async () => {
    const same: Result = { ok: true, saved: 'same' }
    const submit = vi.fn(() => Promise.resolve(same))
    render(<Harness submit={submit} />)
    const button = screen.getByRole('button', { name: 'Salvar' })

    await userEvent.click(button)
    await waitFor(() => expect(screen.getByLabelText('saved')).toHaveTextContent('same'))
    await userEvent.click(button)

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(button).toBeEnabled())
  })
})
