'use client'

import { Button, cn } from '@cbrl/design'
import { useEffect, useState } from 'react'

export const AUTH_EMAIL_INPUT_ID = 'auth-email'

function focusEmail(): void {
  const input = document.getElementById(AUTH_EMAIL_INPUT_ID)
  if (!input) return
  input.scrollIntoView({ behavior: 'smooth', block: 'center' })
  input.focus({ preventScroll: true })
}

function useScrolledOnce(): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    if (window.scrollY > 0) {
      setScrolled(true)
      return
    }
    const onScroll = (): void => setScrolled(true)
    window.addEventListener('scroll', onScroll, { once: true, passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return scrolled
}

export function AuthHeaderAction() {
  const scrolled = useScrolledOnce()
  const label = 'Experimente o Oilio'
  return (
    <div aria-hidden={!scrolled} className={cn('flex items-center', !scrolled && 'invisible')}>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-[69rem]:hidden"
        onClick={focusEmail}
      >
        {label}
      </Button>
      <Button
        type="button"
        size="sm"
        className="hidden min-[69rem]:inline-flex"
        onClick={focusEmail}
      >
        {label}
      </Button>
    </div>
  )
}
