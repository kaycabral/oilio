'use client'

import { Button } from '@cbrl/design'
import { Printer } from 'lucide-react'

export function PrintQuoteButton() {
  return (
    <Button type="button" variant="outline" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      Salvar PDF ou imprimir
    </Button>
  )
}
