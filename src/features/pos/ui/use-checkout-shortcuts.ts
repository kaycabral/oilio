'use client'

import type { PaymentMethod } from '@/domain'
import { useEffect, useRef } from 'react'
import { PAYMENT_OPTIONS } from './PosPayment'

const KEEPS_FOCUS = 'input, textarea, select, button, a, [role="option"], [role="dialog"]'

/**
 * @remarks Checkout keys anywhere on the screen: F1–F4 pick the payment, Esc
 * clears the field. A tap on an empty area gives the focus back to the scan
 * field, so the barcode scanner never types into nowhere.
 */
export function useCheckoutShortcuts(handlers: {
  onPayment: (method: PaymentMethod) => void
  onEscape: () => void
  onRefocus: () => void
}) {
  const latest = useRef(handlers)
  latest.current = handlers

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const option = PAYMENT_OPTIONS.find((o) => o.key === event.key)
      if (option) {
        event.preventDefault()
        latest.current.onPayment(option.method)
      } else if (event.key === 'Escape') {
        latest.current.onEscape()
      }
    }
    const onPointerUp = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return
      if (event.target.closest(KEEPS_FOCUS)) return
      if (document.querySelector('[role="alertdialog"]')) return
      latest.current.onRefocus()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [])
}
