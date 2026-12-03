import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { AUTH_EMAIL_INPUT_ID, AuthHeaderAction } from './auth-brand'

const NAME = 'Experimente o Oilio'

function buttons(): HTMLElement[] {
  return screen.getAllByRole('button', { name: NAME, hidden: true })
}

describe('AuthHeaderAction', () => {
  it('stays hidden until the first scroll, then remains', () => {
    render(<AuthHeaderAction />)
    expect(screen.queryAllByRole('button', { name: NAME })).toHaveLength(0)

    fireEvent.scroll(window)

    expect(screen.getAllByRole('button', { name: NAME })).toHaveLength(2)
  })

  it('is already shown when the page loads scrolled', () => {
    vi.stubGlobal('scrollY', 120)
    render(<AuthHeaderAction />)
    expect(screen.getAllByRole('button', { name: NAME })).toHaveLength(2)
    vi.unstubAllGlobals()
  })

  it('takes the visitor to the e-mail field from either breakpoint button', () => {
    render(
      <>
        <AuthHeaderAction />
        <input id={AUTH_EMAIL_INPUT_ID} aria-label="E-mail" />
      </>,
    )
    const input = screen.getByLabelText('E-mail')
    const scroll = vi.fn()
    input.scrollIntoView = scroll

    expect(buttons()).toHaveLength(2)
    for (const button of buttons()) {
      input.blur()
      fireEvent.click(button)
      expect(input).toHaveFocus()
    }
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it('does nothing when the page has no e-mail field', () => {
    render(<AuthHeaderAction />)
    fireEvent.click(buttons()[0]!)
    expect(document.body).toHaveFocus()
  })
})
