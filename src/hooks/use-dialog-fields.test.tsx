import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useDialogFields } from './use-dialog-fields'

let read: (() => FormData) | null = null

function Harness() {
  const fields = useDialogFields()
  read = fields.readFormData
  return (
    <form>
      <fieldset ref={fields.ref} onInput={fields.refresh}>
        <input aria-label="Nome" name="name" required />
      </fieldset>
      <span>{fields.isValid ? 'valid' : 'invalid'}</span>
    </form>
  )
}

describe('useDialogFields', () => {
  it('tracks validity and reads the surrounding form data', () => {
    render(<Harness />)
    expect(screen.getByText('invalid')).toBeTruthy()
    fireEvent.input(screen.getByLabelText('Nome'), { target: { value: 'Ana' } })
    expect(screen.getByText('valid')).toBeTruthy()
    expect(read?.().get('name')).toBe('Ana')
  })

  it('returns an empty FormData once unmounted', () => {
    const view = render(<Harness />)
    const readAfter = read
    view.unmount()
    expect([...(readAfter?.() ?? new FormData()).keys()]).toEqual([])
  })
})
